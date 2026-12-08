#!/bin/sh
set -eu
cd "$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
action="${1:-up}"
case "$action" in up|update|pull|stop|logs|status|config) ;; *) echo 'Usage: sh scripts/trial.sh [up|update|pull|stop|logs|status|config]' >&2; exit 2;; esac
docker info >/dev/null
if [ ! -f infrastructure/.env.trial ]; then
  cp .env.example infrastructure/.env.trial
  echo 'Created infrastructure/.env.trial for a local-only trial.'
fi
export HAVEN_DEV_ENV_FILE=.env.trial
compose() {
  docker compose -p haven-trial --env-file infrastructure/.env.trial \
    -f infrastructure/docker-compose.yml -f infrastructure/docker-compose.dev.yml \
    -f infrastructure/release/docker-compose.trial.yml "$@"
}
compose config --quiet
case "$action" in up|update|pull) compose pull;; esac
case "$action" in
  up|update)
    # Create host bind parents as the invoking user, before Docker can create
    # output/ as root and prevent browser/acceptance reports on a fresh clone.
    mkdir -p output/dr-reports
    compose up -d --no-build --wait --wait-timeout 900 api worker frontend
    echo 'Haven is ready. Default URL: http://localhost:5180 (FRONTEND_PORT in infrastructure/.env.trial).'
    echo 'Local login: smoke@example.test / admin (or the DMS_E2E_* values in your trial environment).';;
  stop) compose stop;;
  logs) compose logs --tail 100 --no-color;;
  status) compose ps -a;;
esac
