# Verified native security backports

Worker and frontend keep the Alpine package inventory and unfiltered Grype
reports. The runtime libraries are rebuilt from checksum-pinned upstream
sources in `sources.json`. APK version metadata is not falsified or removed.

| Package | Reviewed source | Addressed findings |
|---|---|---|
| zlib | [upstream fix df84af25](https://github.com/madler/zlib/commit/df84af25dc1942490e1d1c899a07619152a46148) | CVE-2026-85091 |
| TIFF | [official 4.7.2 source](https://download.osgeo.org/libtiff/tiff-4.7.2.tar.xz); [row/column validation](https://gitlab.com/libtiff/libtiff/-/merge_requests/546); [decoder fix](https://gitlab.com/libtiff/libtiff/-/commit/782a11d6b5b61c6dc21e714950a4af5bf89f023c) | CVE-2023-52356, CVE-2026-4775 |
| Tesseract | [pinned upstream revision db20f322](https://github.com/tesseract-ocr/tesseract/tree/db20f322d03664d1e878e2fbf6e904f5da755594) containing the upstream fixes | CVE-2026-88047, 88048, 88051, 88052, 88053 |

The Tesseract source still reports 5.5.3. It is not relabeled 5.5.4: the pinned
commit contains fixes ahead of a released distribution package. Training tools,
curl/archive input and OpenMP are disabled; OCR from local files and all five
language packs remain available. TIFF retains JPEG, zlib, zstd and lzma support.
The runtime explicitly installs `xz-libs` and DejaVu fonts for Poppler's standard
PDF font fallback. `TESSDATA_PREFIX=/usr/share/tessdata` binds the compiled OCR
engine to the installed packs; builds require all five packs to be discoverable.
Training/test libraries are excluded.

Builds require zlib `make check`, all 18 enabled TIFF tests and the Tesseract
`fullyconnected_test`, `genericvector_test`, `intproto_test`, `normproto_test`
suites to pass. Other upstream suites needing external model fixtures are not
claimed as verified. Runtime image builds also execute OCR/Poppler compatibility
checks. These checks do not replace OCR quality, load or staging acceptance.

## Gate verification

`scripts/scan-production-images.sh` scans API, worker and frontend, retaining
raw JSON, CycloneDX SBOMs and image inspections. It builds a separate `native`
stage from the current checkout for each image containing backports. Then
`verify-native-hardening.mjs` requires:

1. Scan config digest, runtime filesystem/config and SBOM image identity match.
2. Runtime/source manifests match the reviewed URLs, revisions and checksums.
3. Every runtime binary matches both its manifest and the reference-stage binary.
4. Loader symlinks resolve to patched libraries, checked in a read-only container
   without network or capabilities.
5. Every resolved finding matches an exact reviewed CVE, package and SBOM purl.

Any scanner, download, reference build or verification failure fails the gate.
Unknown findings still fail. Generic ignore rules, suppressed matches and
self-declared VEX statuses are not accepted. Evidence is written to
`*-verified-backports.json`; the raw reports retain the native high findings.
Report **zero unresolved high/critical after verified backports**, not zero raw
scanner findings. When distribution packages contain these fixes, update the
base images and remove the corresponding source-build resolution after rescanning.

Production rollout still requires the audit runtime role, migrations and the
remaining release gates in `PRODUCTION_360_COMPLETION_PLAN.md`.
