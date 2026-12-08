#!/bin/sh
set -eu
apk add --no-cache build-base ca-certificates
mkdir -p /build/zlib /native/usr/share/haven-hardening/licenses
node /hardening/stage-source.mjs zlib /build/zlib.tar.gz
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
