#!/usr/bin/env bash
set -euo pipefail

# Linux CI. Scanners are pinned to official immutable release assets/checksums.
# Scan images already built from this checkout; never deploy them here.
tools_dir="$(mktemp -d)"
trap 'rm -rf "$tools_dir"' EXIT
report_dir="${IMAGE_SECURITY_REPORT_DIR:-output/production-signoff/image-security}"
mkdir -p "$report_dir"
export SYFT_CHECK_FOR_APP_UPDATE=false GRYPE_CHECK_FOR_APP_UPDATE=false

install_scanner() {
  local name="$1" version="$2" checksum="$3"
  local archive="$tools_dir/${name}.tar.gz"
  curl --fail --silent --show-error --location --retry 3 --max-time 120 \
    "https://github.com/anchore/$name/releases/download/v$version/${name}_${version}_linux_amd64.tar.gz" -o "$archive"
  printf '%s  %s\n' "$checksum" "$archive" | sha256sum --check --status
  tar -xzf "$archive" -C "$tools_dir" "$name"
  chmod +x "$tools_dir/$name"
}
install_scanner syft 1.54.0 54a87372498168b2d033e876fd41fa4e8035b872699e525a57046e1f2f09c860
install_scanner grype 0.120.0 a5a1218dce63acdac152a6b3b5bb366e7267e36f4069848cf455543b3fa5700e

if [[ "$#" -ne 3 ]]; then
  echo 'Usage: bash scripts/scan-production-images.sh API_IMAGE WORKER_IMAGE FRONTEND_IMAGE' >&2
  exit 2
fi
labels=(api worker frontend)
index=0
failed=0
for image in "$@"; do
  label="${labels[$index]}"
  docker image inspect "$image" > "$report_dir/$label-image.json"
  # Syft uses a tag as the CycloneDX component version when given a tag.
  # Scan the immutable config ID so both scanners and the identity gate bind
  # their reports to the actual image, regardless of repository/tag spelling.
  image_id="$(docker image inspect --format '{{.Id}}' "$image")"
  "$tools_dir/syft" scan "docker:$image_id" -o "cyclonedx-json=$report_dir/$label-sbom.cdx.json" || failed=1
  # Retain the unfiltered report. Backports require verified source binaries.
  # Reviewed absent-component scope rules require a complete runtime walk and
  # APK inventory; generic ignore rules/VEX are never accepted.
  "$tools_dir/grype" "docker:$image_id" -o json --file "$report_dir/$label-grype.json" || failed=1
  if [[ "$label" == api ]]; then
    node scripts/validate-image-scan.mjs "$report_dir/$label-grype.json" "$report_dir/$label-sbom.cdx.json" \
      "$image" - api "$report_dir/api-image-verification.json" || failed=1
  else
    dockerfile="frontend/Dockerfile"
    [[ "$label" == worker ]] && dockerfile="backend/Dockerfile.worker"
    reference="haven-security-$label-native:verification"
    if docker build --target native -f "$dockerfile" -t "$reference" . > "$report_dir/$label-native-build.log" 2>&1; then
      node scripts/validate-image-scan.mjs "$report_dir/$label-grype.json" "$report_dir/$label-sbom.cdx.json" \
        "$image" "$reference" "$label" "$report_dir/$label-verified-backports.json" || failed=1
    else
      echo "Independent native verification build failed: $label" >&2
      tail -n 30 "$report_dir/$label-native-build.log" >&2
      failed=1
    fi
  fi
  index=$((index + 1))
done
git rev-parse HEAD > "$report_dir/revision.txt"
git status --short > "$report_dir/working-tree.txt"
if [[ "$failed" -ne 0 ]]; then
  echo 'Production image security gate failed; inspect all three retained reports.' >&2
  exit 1
fi
echo 'API, worker and frontend image security gates passed.'
