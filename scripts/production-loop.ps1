$ErrorActionPreference = "Stop"

$commands = @(
  "npm run build",
  "npm run lint",
  "npm test",
  "npm run audit:security",
  "docker compose -f infrastructure/docker-compose.yml -f infrastructure/docker-compose.dev.yml --env-file infrastructure/.env.dev config --quiet",
  "docker compose -f infrastructure/docker-compose.yml -f infrastructure/docker-compose.prod.yml --env-file infrastructure/.env.prod config --quiet"
)

foreach ($command in $commands) {
  Write-Host "==> $command"
  cmd /c $command
  if ($LASTEXITCODE -ne 0) {
    throw "Command failed: $command"
  }
}

Write-Host "Production loop static gates passed."
