#!/usr/bin/env bash
set -euo pipefail
# Linux operator/CI only. Build/scan locally; publication requires --publish.
# No deployment, database connection, login or migration is performed here.
[[ $# -eq 1 && ( "$1" == '--local' || "$1" == '--publish' ) ]] || { echo 'Usage: release-build.sh --local|--publish' >&2; exit 2; }
[[ -z "$(git status --porcelain)" ]] || { echo 'Commit/review source before building release images.' >&2; exit 1; }
revision="$(git rev-parse HEAD)"
assert_source_unchanged() {
  [[ -z "$(git status --porcelain)" && "$(git rev-parse HEAD)" == "$revision" ]] || { echo 'Source changed during the release build; discard these images and restart from the reviewed revision.' >&2; exit 1; }
}
node scripts/haven-plugin.mjs verify
npm run build
node scripts/release-manifest.mjs
report_dir="output/release/images/$revision"
mkdir -p "$report_dir"
repositories=("${HAVEN_API_REPOSITORY:?Fill reviewed API registry repository}" "${HAVEN_WORKER_REPOSITORY:?Fill reviewed worker repository}" "${HAVEN_FRONTEND_REPOSITORY:?Fill reviewed frontend repository}")
files=(backend/Dockerfile backend/Dockerfile.worker frontend/Dockerfile)
images=()
for index in 0 1 2; do
  repository="${repositories[$index]}"
  [[ "$repository" =~ ^[a-zA-Z0-9.-]+(:[0-9]+)?/[a-z0-9._/-]+$ && "$repository" != *..* ]] || { echo 'Invalid registry repository.' >&2; exit 1; }
  image="$repository:$revision"
  docker build --platform linux/amd64 --label "org.opencontainers.image.revision=$revision" -f "${files[$index]}" -t "$image" .
  images+=("$image")
done
assert_source_unchanged
IMAGE_SECURITY_REPORT_DIR="$report_dir/security" bash scripts/scan-production-images.sh "${images[@]}"
assert_source_unchanged
for index in 0 1 2; do
  image="${images[$index]}"
  if [[ "$1" == '--publish' ]]; then
    assert_source_unchanged
    docker push "$image"
    docker pull "$image"
  fi
  docker image inspect "$image" > "$report_dir/$index-image.json"
done
assert_source_unchanged
node scripts/release-image-evidence.mjs "$report_dir" "$1"
