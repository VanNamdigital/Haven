#!/bin/sh
set -eu
apk add --no-cache build-base curl ca-certificates
mkdir -p /build/zlib /native/usr/share/haven-hardening/licenses
curl --fail --location --retry 3 --max-time 120 https://codeload.github.com/madler/zlib/tar.gz/df84af25dc1942490e1d1c899a07619152a46148 -o /build/zlib.tar.gz
echo '03a76732cfaa124c58b67600699d935d081604385c03aa282f81a101b7536161  /build/zlib.tar.gz' | sha256sum -c -
tar -xzf /build/zlib.tar.gz -C /build/zlib --strip-components=1
cd /build/zlib
./configure --prefix=/usr --libdir=/lib
make -j2
if ! make check > /native/usr/share/haven-hardening/zlib-tests.log 2>&1; then
  cat /native/usr/share/haven-hardening/zlib-tests.log
  exit 1
fi
cat /native/usr/share/haven-hardening/zlib-tests.log
make install DESTDIR=/native
cp LICENSE /native/usr/share/haven-hardening/licenses/zlib.txt
# Native binaries keep upstream version strings. The versioned source
# manifest and runtime binary hashes describe the backport, not a fabricated version.
node /hardening/write-proof.mjs /native zlib
