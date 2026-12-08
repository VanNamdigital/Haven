param(
  [ValidateSet('up', 'update', 'pull', 'stop', 'logs', 'status', 'config')]
  [string]$Action = 'up',
  [string]$ImageTag
)
$ErrorActionPreference = 'Stop'
$trialRoot = Split-Path -Parent $PSScriptRoot
Push-Location $trialRoot
try {
  & docker info --format '{{.ServerVersion}}' | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop with Linux containers before running the trial.' }
  if (-not (Test-Path -LiteralPath 'infrastructure/.env.trial')) {
    Copy-Item -LiteralPath '.env.example' -Destination 'infrastructure/.env.trial'
    Write-Host 'Created infrastructure/.env.trial for a local-only trial.'
  }
  $env:HAVEN_DEV_ENV_FILE = '.env.trial'
  if ($ImageTag) { $env:HAVEN_TRIAL_IMAGE_TAG = $ImageTag }
  $trialCompose = @('compose', '-p', 'haven-trial', '--env-file', 'infrastructure/.env.trial', '-f', 'infrastructure/docker-compose.yml', '-f', 'infrastructure/docker-compose.dev.yml', '-f', 'infrastructure/release/docker-compose.trial.yml')
  & docker @trialCompose config --quiet
  if ($LASTEXITCODE -ne 0) { throw 'Invalid trial Compose configuration.' }
  if ($Action -in @('up', 'update', 'pull')) {
    & docker @trialCompose pull
    if ($LASTEXITCODE -ne 0) { throw 'Image pull failed. Check network access and the published image tag; no services were changed.' }
  }
  switch ($Action) {
    { $_ -in @('up','update') } {
      New-Item -ItemType Directory -Force -Path 'output/dr-reports' | Out-Null
      & docker @trialCompose up -d --no-build --wait --wait-timeout 900 api worker frontend
      if ($LASTEXITCODE -ne 0) { throw 'Trial startup failed. Run scripts/trial.ps1 logs for diagnostics.' }
      Write-Host 'Haven is ready. Default: http://localhost:5180 (use FRONTEND_PORT from infrastructure/.env.trial if changed).'
      Write-Host 'Local trial login: smoke@example.test / admin (or DMS_E2E_EMAIL / DMS_E2E_PASSWORD from your trial environment).'
    }
    'stop' { & docker @trialCompose stop }
    'status' { & docker @trialCompose ps -a }
    'logs' { & docker @trialCompose logs --tail 100 --no-color }
  }
  if ($LASTEXITCODE -ne 0) { throw "Trial action '$Action' failed." }
} finally { Pop-Location }
