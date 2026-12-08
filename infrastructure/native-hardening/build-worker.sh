#!/bin/sh
set -eu
sh /hardening/build-zlib.sh
apk add --no-cache cmake ninja pkgconf leptonica-dev libjpeg-turbo-dev zstd-dev xz-dev gtest-dev icu-dev
cp -a /native/lib/* /lib/
cp -a /native/usr/include/* /usr/include/
mkdir -p /build/tiff /build/tesseract
node /hardening/stage-source.mjs tiff /build/tiff.tar.xz
tar -xJf /build/tiff.tar.xz -C /build/tiff --strip-components=1
cmake -S /build/tiff -B /build/tiff-build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=/usr -DCMAKE_INSTALL_LIBDIR=lib -Dtiff-tools=OFF -Dtiff-contrib=OFF -Dtiff-tests=ON -Dwebp=OFF -Dlerc=OFF -Djbig=OFF
cmake --build /build/tiff-build -j2
if ! ctest --test-dir /build/tiff-build --output-on-failure > /native/usr/share/haven-hardening/tiff-tests.log 2>&1; then
  cat /native/usr/share/haven-hardening/tiff-tests.log
  exit 1
fi
cat /native/usr/share/haven-hardening/tiff-tests.log
DESTDIR=/native cmake --install /build/tiff-build
cp /build/tiff/LICENSE.md /native/usr/share/haven-hardening/licenses/tiff.txt
cp -a /native/usr/lib/libtiff* /usr/lib/
node /hardening/stage-source.mjs tesseract-ocr /build/tesseract.tar.gz
tar -xzf /build/tesseract.tar.gz -C /build/tesseract --strip-components=1
mkdir -p /build/tesseract/unittest/third_party/googletest
# Release tarballs omit the googletest submodule. Use Alpine's packaged tests.
cp /hardening/system-gtest.cmake /build/tesseract/unittest/third_party/googletest/CMakeLists.txt
cmake -S /build/tesseract -B /build/tesseract-build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=/usr -DCMAKE_INSTALL_LIBDIR=lib -DBUILD_SHARED_LIBS=ON -DBUILD_TRAINING_TOOLS=OFF -DBUILD_TESTS=ON -DOPENMP_BUILD=OFF -DDISABLE_ARCHIVE=ON -DDISABLE_CURL=ON -DGRAPHICS_DISABLED=ON
cmake --build /build/tesseract-build -j2 --target tesseract fullyconnected_test genericvector_test intproto_test normproto_test
if ! ctest --test-dir /build/tesseract-build -R '^(fullyconnected_test|genericvector_test|intproto_test|normproto_test)$' --output-on-failure > /native/usr/share/haven-hardening/tesseract-tests.log 2>&1; then
  cat /native/usr/share/haven-hardening/tesseract-tests.log
  exit 1
fi
cat /native/usr/share/haven-hardening/tesseract-tests.log
DESTDIR=/native cmake --install /build/tesseract-build
cp /build/tesseract/LICENSE /native/usr/share/haven-hardening/licenses/tesseract-ocr.txt
node /hardening/write-proof.mjs /native zlib tiff tesseract-ocr
