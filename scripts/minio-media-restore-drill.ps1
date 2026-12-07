param(
  [Parameter(Mandatory = $true)]
  [string]$BackupDirectory,
  [string]$OutputDir = "output\dr-reports",
  [string]$MinioContainer = "dms-minio",
  [string]$Alias = "dmslocal",
  [string]$Endpoint = "http://localhost:9000",
  [string]$AccessKey = $(if ($env:MINIO_ROOT_USER) { $env:MINIO_ROOT_USER } else { "minioadmin" }),
  [string]$SecretKey = $(if ($env:MINIO_ROOT_PASSWORD) { $env:MINIO_ROOT_PASSWORD } else { "minioadmin123" })
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $BackupDirectory)) {
  throw "BackupDirectory does not exist: $BackupDirectory"
}

$backupFile = Get-ChildItem -LiteralPath $BackupDirectory -File -Recurse | Select-Object -First 1
if (-not $backupFile) {
  throw "BackupDirectory contains no files to restore: $BackupDirectory"
}

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
$timestamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$bucket = "dms-media-restore-drill-$timestamp"
$objectKey = "_restore_drill/$($backupFile.Name)"
$containerInput = "/tmp/dms-media-restore-input-$timestamp.bin"
$reportPath = Join-Path $OutputDir "minio-media-restore-report.txt"
$jsonReportPath = Join-Path $OutputDir "minio-media-restore-report.json"
$stagingDir = Join-Path $OutputDir "immutable-media-$timestamp"
$stagedBackupFile = Join-Path $stagingDir $backupFile.Name

function Invoke-Checked {
  param([string]$Description, [scriptblock]$Command)
  & $Command
  if ($LASTEXITCODE -ne 0) {
    throw "$Description failed with exit code $LASTEXITCODE"
  }
}

New-Item -ItemType Directory -Force -Path $stagingDir | Out-Null
Copy-Item -LiteralPath $backupFile.FullName -Destination $stagedBackupFile -Force
$sourceHash = (Get-FileHash -LiteralPath $stagedBackupFile -Algorithm SHA256).Hash.ToLowerInvariant()

try {
  Invoke-Checked "MinIO alias setup" {
    docker exec $MinioContainer mc alias set $Alias $Endpoint $AccessKey $SecretKey
  }
  Invoke-Checked "Create restore drill bucket" {
    docker exec $MinioContainer mc mb --ignore-existing "$Alias/$bucket"
  }
  Invoke-Checked "Copy backup media into MinIO container" {
    docker cp $stagedBackupFile "${MinioContainer}:$containerInput"
  }
  Invoke-Checked "Restore media object to scratch bucket" {
    docker exec $MinioContainer mc cp $containerInput "$Alias/$bucket/$objectKey"
  }

  $restoreHashLine = docker exec $MinioContainer sh -lc "mc cat '$Alias/$bucket/$objectKey' | sha256sum"
  if ($LASTEXITCODE -ne 0) {
    throw "Restored object hash failed."
  }
  $restoreHash = (($restoreHashLine -join "`n") -split "\s+")[0].ToLowerInvariant()
  if ($sourceHash -ne $restoreHash) {
    throw "Restored object hash mismatch. source=$sourceHash restored=$restoreHash"
  }

  @(
    "source_file=$($backupFile.FullName)",
    "staged_source_file=$stagedBackupFile",
    "source_sha256=$sourceHash",
    "restore_bucket=$bucket",
    "restore_object=$objectKey",
    "restored_sha256=$restoreHash",
    "status=passed"
  ) | Set-Content -LiteralPath $reportPath -Encoding UTF8

  @{
    timestamp = (Get-Date).ToUniversalTime().ToString("o")
    sourceFile = $backupFile.FullName
    stagedSourceFile = $stagedBackupFile
    sourceSha256 = $sourceHash
    restoreBucket = $bucket
    restoreObject = $objectKey
    restoredSha256 = $restoreHash
    status = "passed"
  } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $jsonReportPath -Encoding UTF8
} finally {
  docker exec $MinioContainer sh -lc "mc rm --versions --force '$Alias/$bucket/$objectKey' >/dev/null 2>&1 || true; mc rb --force '$Alias/$bucket' >/dev/null 2>&1 || true; rm -f '$containerInput'" | Out-Null
}

Write-Output "MinIO backup media restore drill passed. Report: $reportPath JSON: $jsonReportPath"
