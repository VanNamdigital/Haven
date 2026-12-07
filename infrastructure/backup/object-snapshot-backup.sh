#!/usr/bin/env bash
set -euo pipefail
# Operator only: freeze app/worker writes and pair with the same DB recovery point.
[[ "${HAVEN_WRITES_QUIESCED:-}" == true && "${HAVEN_BACKUP_DESTINATION_INDEPENDENT:-}" == true ]] || { echo 'Quiesced writes and independently reviewed off-site destination are required.' >&2; exit 1; }
source_remote="${HAVEN_OBJECT_SOURCE_REMOTE:?Fill source rclone remote name}"
target_remote="${HAVEN_OBJECT_BACKUP_REMOTE:?Fill independent rclone remote name}"
[[ "$source_remote" =~ ^[a-zA-Z0-9_-]+$ && "$target_remote" =~ ^[a-zA-Z0-9_-]+$ && "$source_remote" != "$target_remote" ]] || { echo 'Invalid/same remote names.' >&2; exit 1; }
inventory="${HAVEN_OBJECT_INVENTORY:?Fill captured PASSED inventory path}"
[[ -f "$inventory" && -f "$inventory.sha256" ]] || { echo 'Inventory and SHA sidecar required.' >&2; exit 1; }
node scripts/validate-object-inventory.mjs "$inventory"
inventory_dir="$(dirname "$inventory")"
inventory_name="$(basename "$inventory")"
(cd "$inventory_dir" && sha256sum --check --status "$inventory_name.sha256")
snapshot="${HAVEN_RECOVERY_POINT_ID:?Fill shared DB/object recovery-point identifier}"
[[ "$snapshot" =~ ^[a-zA-Z0-9][a-zA-Z0-9_-]{0,100}$ ]] || { echo 'Invalid recovery-point identifier.' >&2; exit 1; }
destination="$target_remote:haven-recovery/$snapshot"
for bucket in "${MINIO_BUCKET_FILES:?}" "${MINIO_BUCKET_TEMP:?}" "${MINIO_BUCKET_QUARANTINE:?}" "${MINIO_BUCKET_PROCESSED:?}"; do
  [[ "$bucket" =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ ]] || { echo 'Invalid bucket.' >&2; exit 1; }
  rclone copy "$source_remote:$bucket" "$destination/$bucket" --retries 3 --low-level-retries 5 --log-level ERROR
  rclone check "$source_remote:$bucket" "$destination/$bucket" --download --one-way --log-level ERROR
done
rclone copyto "$inventory" "$destination/evidence/$inventory_name" --log-level ERROR
rclone copyto "$inventory.sha256" "$destination/evidence/$inventory_name.sha256" --log-level ERROR
printf 'Verified object snapshot copied for recovery point %s. Run DB/inventory restore verification separately.\n' "$snapshot"
