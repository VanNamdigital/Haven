#!/bin/sh
set -eu

cron_expr="${POSTGRES_BACKUP_CRON:-0 2 * * *}"
env_file="/run/haven-postgres-backup.env"

mkdir -p /run
printenv | while IFS='=' read -r key value; do
  case "$key" in
    ''|*[!A-Za-z0-9_]*)
      continue
      ;;
  esac
  escaped_value=$(printf '%s' "$value" | sed "s/'/'\\''/g")
  printf "export %s='%s'\n" "$key" "$escaped_value"
done > "$env_file"
chmod 600 "$env_file"

printf '%s . %s; /usr/local/bin/postgres-daily-backup.sh >> /proc/1/fd/1 2>> /proc/1/fd/2\n' \
  "$cron_expr" \
  "$env_file" \
  > /etc/crontabs/root

if [ "${POSTGRES_BACKUP_RUN_ON_START:-false}" = "true" ]; then
  /usr/local/bin/postgres-daily-backup.sh
fi

exec crond -f -l "${POSTGRES_BACKUP_CRON_LOG_LEVEL:-8}"
