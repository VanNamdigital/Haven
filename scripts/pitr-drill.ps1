param(
  [string]$OutputDir = "output\dr-reports",
  [string]$Container = "dms-postgres",
  [string]$Database = "dms",
  [string]$User = "dms",
  [string]$WalArchivePath = "",
  [int]$RestorePort = 55432
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$runId = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$reportPath = Join-Path $OutputDir "pitr-drill-report.txt"
$jsonReportPath = Join-Path $OutputDir "pitr-drill-report.json"
$timestamp = (Get-Date).ToUniversalTime().ToString("o")
$baseBackupDir = "/tmp/dms-pitr-base-$runId"
$restoreDir = "/tmp/dms-pitr-restore-$runId"
$markerId = "pitr-marker-$runId"

function Invoke-PsqlScalar {
  param([string]$Sql)
  $value = docker exec $Container psql -U $User -d $Database -Atc $Sql
  if ($LASTEXITCODE -ne 0) {
    throw "psql failed for query: $Sql"
  }
  return ($value -join "`n").Trim()
}

function Invoke-Checked {
  param([string]$Description, [scriptblock]$Command)
  & $Command
  if ($LASTEXITCODE -ne 0) {
    throw "$Description failed with exit code $LASTEXITCODE"
  }
}

function Wait-ForArchivedWal {
  param([string]$WalFile)
  for ($attempt = 1; $attempt -le 30; $attempt++) {
    docker exec $Container sh -lc "test -f '/wal_archive/$WalFile'"
    if ($LASTEXITCODE -eq 0) {
      return
    }
    Start-Sleep -Seconds 1
  }
  throw "WAL archive file was not available after waiting: $WalFile"
}

$archiveMode = Invoke-PsqlScalar "show archive_mode;"
$walLevel = Invoke-PsqlScalar "show wal_level;"
$archiveCommand = Invoke-PsqlScalar "show archive_command;"

Invoke-Checked "WAL archive ownership" {
  docker exec $Container sh -lc "chown -R postgres:postgres /wal_archive"
}

$lines = @(
  "timestamp=$timestamp",
  "container=$Container",
  "database=$Database",
  "archive_mode=$archiveMode",
  "wal_level=$walLevel",
  "archive_command=$archiveCommand"
)

if ($archiveMode -ne "on" -and $archiveMode -ne "always") {
  $lines += "status=blocked"
  $lines += "reason=PostgreSQL archive_mode must be on/always before a real PITR drill can run."
  $lines | Set-Content -LiteralPath $reportPath -Encoding UTF8
  throw "PITR drill blocked: PostgreSQL archive_mode is '$archiveMode'. Configure WAL archiving, then rerun. Report: $reportPath"
}

if ($walLevel -ne "replica" -and $walLevel -ne "logical") {
  $lines += "status=blocked"
  $lines += "reason=PostgreSQL wal_level must be replica/logical before PITR is valid."
  $lines | Set-Content -LiteralPath $reportPath -Encoding UTF8
  throw "PITR drill blocked: PostgreSQL wal_level is '$walLevel'. Report: $reportPath"
}

if ($WalArchivePath -and -not (Test-Path -LiteralPath $WalArchivePath)) {
  $lines += "status=blocked"
  $lines += "reason=WAL archive path does not exist: $WalArchivePath"
  $lines | Set-Content -LiteralPath $reportPath -Encoding UTF8
  throw "PITR drill blocked: WAL archive path does not exist. Report: $reportPath"
}

$restorePoint = "dms_pitr_drill_$runId"
$restoreStarted = $false

try {
  Invoke-Checked "PITR marker table setup" {
    docker exec $Container psql -U $User -d $Database -c "create table if not exists dms_pitr_drill_markers (id text primary key, phase text not null, created_at timestamptz not null default now());"
  }
  Invoke-Checked "PITR base backup cleanup" {
    docker exec $Container sh -lc "rm -rf '$baseBackupDir' '$restoreDir'"
  }
  Invoke-Checked "PITR base backup" {
    docker exec $Container pg_basebackup -U $User -D $baseBackupDir -Fp -Xs -c fast
  }
  Invoke-Checked "PITR pre-target marker insert" {
    docker exec $Container psql -U $User -d $Database -c "insert into dms_pitr_drill_markers(id, phase) values ('$markerId', 'before_restore_point');"
  }

  $restoreLsn = Invoke-PsqlScalar "select pg_create_restore_point('$restorePoint');"
  $currentWal = Invoke-PsqlScalar "select pg_walfile_name('$restoreLsn');"

  Invoke-Checked "PITR post-target marker insert" {
    docker exec $Container psql -U $User -d $Database -c "insert into dms_pitr_drill_markers(id, phase) values ('$markerId-after-target', 'after_restore_point');"
  }
  Invoke-Checked "PITR WAL switch" {
    docker exec $Container psql -U $User -d $Database -c "select pg_switch_wal();"
  }
  Wait-ForArchivedWal $currentWal
  Invoke-Checked "PITR restore directory prepare" {
    docker exec $Container sh -lc "cp -a '$baseBackupDir' '$restoreDir' && chmod 700 '$restoreDir' && rm -f '$restoreDir/postmaster.pid' && touch '$restoreDir/recovery.signal' && cat >> '$restoreDir/postgresql.auto.conf' <<'EOF'
restore_command = 'cp /wal_archive/%f %p'
recovery_target_name = '$restorePoint'
recovery_target_inclusive = true
recovery_target_action = 'promote'
EOF"
  }
  Invoke-Checked "PITR restore directory ownership" {
    docker exec $Container sh -lc "chown -R postgres:postgres '$restoreDir'"
  }
  Invoke-Checked "PITR restore instance start" {
    docker exec -u postgres $Container pg_ctl -D $restoreDir -o "-p $RestorePort -c listen_addresses='' -c unix_socket_directories='/tmp'" -w start
  }
  $restoreStarted = $true

  $preMarkerCount = docker exec $Container psql -h /tmp -p $RestorePort -U $User -d $Database -Atc "select count(*) from dms_pitr_drill_markers where id = '$markerId' and phase = 'before_restore_point';"
  if ($LASTEXITCODE -ne 0) {
    throw "PITR restore verification failed for pre-target marker."
  }
  $postMarkerCount = docker exec $Container psql -h /tmp -p $RestorePort -U $User -d $Database -Atc "select count(*) from dms_pitr_drill_markers where id = '$markerId-after-target' and phase = 'after_restore_point';"
  if ($LASTEXITCODE -ne 0) {
    throw "PITR restore verification failed for post-target marker."
  }

  if ([int](($preMarkerCount -join "`n").Trim()) -ne 1) {
    throw "PITR restore did not recover the pre-target marker."
  }
  if ([int](($postMarkerCount -join "`n").Trim()) -ne 0) {
    throw "PITR restore included data after the recovery target."
  }

  $lines += "restore_point=$restorePoint"
  $lines += "restore_lsn=$restoreLsn"
  $lines += "wal_file=$currentWal"
  $lines += "base_backup_dir=$baseBackupDir"
  $lines += "restore_dir=$restoreDir"
  $lines += "restore_port=$RestorePort"
  $lines += "marker_id=$markerId"
  $lines += "pre_marker_count=1"
  $lines += "post_marker_count=0"
  $lines += "status=passed"
  $lines | Set-Content -LiteralPath $reportPath -Encoding UTF8

  @{
    timestamp = $timestamp
    container = $Container
    database = $Database
    archiveMode = $archiveMode
    walLevel = $walLevel
    archiveCommand = $archiveCommand
    restorePoint = $restorePoint
    restoreLsn = $restoreLsn
    walFile = $currentWal
    markerId = $markerId
    preMarkerCount = 1
    postMarkerCount = 0
    status = "passed"
  } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $jsonReportPath -Encoding UTF8
} finally {
  if ($restoreStarted) {
    docker exec -u postgres $Container pg_ctl -D $restoreDir -m fast -w stop | Out-Null
  }
  docker exec $Container sh -lc "rm -rf '$baseBackupDir' '$restoreDir'" | Out-Null
}

Write-Output "PITR full restore drill passed. Report: $reportPath JSON: $jsonReportPath"
