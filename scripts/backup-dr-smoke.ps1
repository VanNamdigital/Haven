param(
  [string]$OutputDir = "output\backup-smoke",
  [string]$DbUser = $(if ($env:POSTGRES_USER) { $env:POSTGRES_USER } else { "dms" }),
  [string]$MinioAccessKey = $(if ($env:MINIO_ROOT_USER) { $env:MINIO_ROOT_USER } else { "minioadmin" }),
  [string]$MinioSecretKey = $(if ($env:MINIO_ROOT_PASSWORD) { $env:MINIO_ROOT_PASSWORD } else { "minioadmin123" })
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$timestamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$restoreDb = "dms_restore_drill_$timestamp"
$pgDumpPath = "/tmp/$restoreDb.dump"
$restoreBucket = "dms-restore-drill-$timestamp"
$drillObjectKey = "_backup_drill/object-$timestamp.txt"
$requiredBuckets = @("dms-files", "dms-temp", "dms-processed", "dms-quarantine")

function Invoke-Checked {
  param(
    [string]$Description,
    [scriptblock]$Command
  )

  & $Command
  if ($LASTEXITCODE -ne 0) {
    throw "$Description failed with exit code $LASTEXITCODE"
  }
}

$schemaPath = Join-Path $OutputDir "postgres-schema.sql"
$bucketPath = Join-Path $OutputDir "minio-buckets.txt"
$restoreReportPath = Join-Path $OutputDir "restore-drill.txt"

docker exec dms-postgres pg_dump -U $DbUser -d dms --schema-only | Set-Content -LiteralPath $schemaPath -Encoding UTF8
if ((Get-Item -LiteralPath $schemaPath).Length -le 0) {
  throw "PostgreSQL schema dump is empty."
}

docker exec dms-minio sh -lc "ls -1 /data | sort" | Set-Content -LiteralPath $bucketPath -Encoding UTF8
$buckets = Get-Content -LiteralPath $bucketPath
foreach ($required in $requiredBuckets) {
  if ($buckets -notcontains $required) {
    throw "MinIO bucket missing: $required"
  }
}

try {
  Invoke-Checked "PostgreSQL custom backup" {
    docker exec dms-postgres pg_dump -U $DbUser -d dms -Fc -f $pgDumpPath
  }
  Invoke-Checked "PostgreSQL restore database create" {
    docker exec dms-postgres createdb -U $DbUser $restoreDb
  }
  Invoke-Checked "PostgreSQL restore drill" {
    docker exec dms-postgres pg_restore --no-owner --no-privileges -U $DbUser -d $restoreDb $pgDumpPath
  }

  $tableCount = docker exec dms-postgres psql -U $DbUser -d $restoreDb -Atc "select count(*) from information_schema.tables where table_schema = 'public';"
  if ($LASTEXITCODE -ne 0) {
    throw "PostgreSQL restore verification query failed."
  }
  if ([int]$tableCount -le 0) {
    throw "PostgreSQL restore drill produced no public tables."
  }

  Invoke-Checked "MinIO alias setup" {
    docker exec dms-minio mc alias set dmslocal http://localhost:9000 $MinioAccessKey $MinioSecretKey
  }
  foreach ($bucket in $requiredBuckets) {
    Invoke-Checked "MinIO bucket versioning enable $bucket" {
      docker exec dms-minio mc version enable "dmslocal/$bucket"
    }
    $versionInfo = docker exec dms-minio mc version info "dmslocal/$bucket"
    if ($LASTEXITCODE -ne 0 -or ($versionInfo -join "`n") -notmatch "versioning is enabled") {
      throw "MinIO bucket versioning is not enabled for $bucket."
    }
  }

  Invoke-Checked "MinIO drill temp setup" {
    docker exec dms-minio sh -lc "rm -rf /tmp/dms-backup-drill && mkdir -p /tmp/dms-backup-drill && printf '%s' 'DMS binary restore drill $timestamp' > /tmp/dms-backup-drill/source.bin"
  }
  Invoke-Checked "MinIO source object write" {
    docker exec dms-minio mc cp /tmp/dms-backup-drill/source.bin "dmslocal/dms-files/$drillObjectKey"
  }
  Invoke-Checked "MinIO object backup copy" {
    docker exec dms-minio mc cp "dmslocal/dms-files/$drillObjectKey" /tmp/dms-backup-drill/backup.bin
  }
  Invoke-Checked "MinIO restore bucket create" {
    docker exec dms-minio mc mb --ignore-existing "dmslocal/$restoreBucket"
  }
  Invoke-Checked "MinIO binary restore copy" {
    docker exec dms-minio mc cp /tmp/dms-backup-drill/backup.bin "dmslocal/$restoreBucket/$drillObjectKey"
  }

  $sourceHashLine = docker exec dms-minio sh -lc "sha256sum /tmp/dms-backup-drill/source.bin"
  if ($LASTEXITCODE -ne 0) {
    throw "MinIO source hash failed."
  }
  $sourceHash = (($sourceHashLine -join "`n") -split "\s+")[0]
  $restoreHashLine = docker exec dms-minio sh -lc "mc cat 'dmslocal/$restoreBucket/$drillObjectKey' | sha256sum"
  if ($LASTEXITCODE -ne 0) {
    throw "MinIO restored object hash failed."
  }
  $restoreHash = (($restoreHashLine -join "`n") -split "\s+")[0]
  if ($sourceHash -ne $restoreHash) {
    throw "MinIO restored object hash mismatch."
  }

  Invoke-Checked "MinIO drill source cleanup" {
    docker exec dms-minio mc rm --versions --force "dmslocal/dms-files/$drillObjectKey"
  }
  Invoke-Checked "MinIO drill restore cleanup" {
    docker exec dms-minio mc rb --force "dmslocal/$restoreBucket"
  }
  docker exec dms-minio sh -lc "rm -rf /tmp/dms-backup-drill" | Out-Null
  $minioResult = "minio_binary_restore_sha256=$restoreHash"

  @(
    "postgres_restore_database=$restoreDb"
    "postgres_public_table_count=$tableCount"
    "minio_restore_bucket=$restoreBucket"
    $minioResult
  ) | Set-Content -LiteralPath $restoreReportPath -Encoding UTF8
} finally {
  docker exec dms-postgres dropdb --if-exists -U $DbUser $restoreDb | Out-Null
  docker exec dms-postgres rm -f $pgDumpPath | Out-Null
  docker exec dms-minio sh -lc "mc alias set dmslocal http://localhost:9000 $MinioAccessKey $MinioSecretKey >/dev/null 2>&1 || true; mc rm --versions --force 'dmslocal/dms-files/$drillObjectKey' >/dev/null 2>&1 || true; mc rb --force 'dmslocal/$restoreBucket' >/dev/null 2>&1 || true; rm -rf /tmp/dms-backup-drill" | Out-Null
}

Write-Output "Backup/DR restore drill passed: schema=$schemaPath buckets=$bucketPath report=$restoreReportPath"
