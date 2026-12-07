#!/bin/sh
set -eu

: "${POSTGRES_HOST:=postgres}"
: "${POSTGRES_PORT:=5432}"
: "${POSTGRES_DB:=dms}"
: "${POSTGRES_USER:=dms}"
: "${POSTGRES_BACKUP_DIR:=/backups}"
: "${POSTGRES_BACKUP_RETENTION_DAYS:=14}"
: "${POSTGRES_BACKUP_REQUIRE_REMOTE:=false}"

mkdir -p "$POSTGRES_BACKUP_DIR"
umask 077

backup_file="$POSTGRES_BACKUP_DIR/haven-$(date -u +%Y%m%dT%H%M%SZ).sql.gz"
tmp_file="$backup_file.tmp"
dump_file="$backup_file.dump.tmp"

cleanup_tmp() {
  rm -f "$tmp_file" "$dump_file"
}
trap cleanup_tmp EXIT INT TERM

export PGPASSWORD="${POSTGRES_PASSWORD:-}"
pg_dump -h "$POSTGRES_HOST" -p "$POSTGRES_PORT" -U "$POSTGRES_USER" "$POSTGRES_DB" -f "$dump_file"
test -s "$dump_file"
gzip -c "$dump_file" > "$tmp_file"
gzip -t "$tmp_file"
mv "$tmp_file" "$backup_file"
chmod 600 "$backup_file"
(cd "$POSTGRES_BACKUP_DIR" && sha256sum "$(basename "$backup_file")") > "$backup_file.sha256"

remote_copied=false

if [ -n "${POSTGRES_BACKUP_RCLONE_REMOTE:-}" ]; then
  rclone copy "$backup_file" "$POSTGRES_BACKUP_RCLONE_REMOTE" --checksum
  rclone copy "$backup_file.sha256" "$POSTGRES_BACKUP_RCLONE_REMOTE" --checksum
  remote_copied=true
fi

if [ -n "${POSTGRES_BACKUP_REMOTE_COMMAND:-}" ]; then
  export BACKUP_FILE="$backup_file"
  sh -lc "$POSTGRES_BACKUP_REMOTE_COMMAND"
  remote_copied=true
fi

if [ "$POSTGRES_BACKUP_REQUIRE_REMOTE" = "true" ] && [ "$remote_copied" != "true" ]; then
  echo "POSTGRES_BACKUP_REQUIRE_REMOTE=true but no remote backup target is configured." >&2
  exit 1
fi

if [ "$POSTGRES_BACKUP_RETENTION_DAYS" -gt 0 ] 2>/dev/null; then
  find "$POSTGRES_BACKUP_DIR" -type f \( -name 'haven-*.sql.gz' -o -name 'dms-*.sql.gz' \) -mtime +"$POSTGRES_BACKUP_RETENTION_DAYS" -delete
  find "$POSTGRES_BACKUP_DIR" -type f \( -name 'haven-*.sql.gz.sha256' -o -name 'dms-*.sql.gz.sha256' \) -mtime +"$POSTGRES_BACKUP_RETENTION_DAYS" -delete
fi

printf '{"formatVersion":1,"completedAt":"%s","sha256":"%s","remoteCopied":%s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(cut -d ' ' -f1 "$backup_file.sha256")" "$remote_copied" > "$POSTGRES_BACKUP_DIR/backup-status.json.tmp"
mv "$POSTGRES_BACKUP_DIR/backup-status.json.tmp" "$POSTGRES_BACKUP_DIR/backup-status.json"

echo "PostgreSQL backup written: $backup_file"
