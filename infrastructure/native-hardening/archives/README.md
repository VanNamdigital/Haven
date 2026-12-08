# Pinned upstream source archives

These are unmodified upstream source archives for the native builds. Their
original URLs, revisions, SHA-256 hashes and reviewed fixes are in `../sources.json`.
Upstream licenses remain inside each archive and are copied into the runtime's
`/usr/share/haven-hardening/licenses/` by the build scripts.

Run `node infrastructure/native-hardening/stage-source.mjs --verify` before
building. Updating an archive requires reviewing its source, checksum and fixes,
then rebuilding and checking the native binaries, tests, SBOM and runtime images.
