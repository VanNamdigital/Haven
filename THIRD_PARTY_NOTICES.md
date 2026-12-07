# Third-party components

Haven CE's combined application is AGPL-3.0-only. Dependencies, services, fonts and
separately licensed files retain their own copyrights and license conditions;
this file does not relicense them. Exact npm versions are in package-lock.json.
The generated inventory is [licenses/npm-inventory.json](licenses/npm-inventory.json),
with installed package license/NOTICE texts under `licenses/npm/`. Run
`node scripts/collect-third-party-notices.mjs` after a lockfile/dependency change.
Metadata is a discovery aid; a package's actual license text takes precedence.

| Component | License / scope | Source and notices |
| --- | --- | --- |
| xeokit-sdk 2.6.114 | AGPL-3.0; integrated browser BIM viewer | https://github.com/xeokit/xeokit-sdk; installed LICENSE includes additional dependency notices |
| xeokit-convert 1.3.2 | Installed LICENSE says AGPL-3.0 although npm metadata says MIT; follow the actual license for this distribution | https://github.com/xeokit/xeokit-convert; source patches are in scripts/patch-loaders-polyfills.mjs |
| web-ifc 0.0.70 | MPL-2.0 | https://github.com/ThatOpen/engine_web-ifc; source/notice requirements remain applicable to the WASM/parser |
| sharp / libvips | Apache-2.0 wrapper plus LGPL-3.0-or-later native components | https://github.com/lovell/sharp; https://github.com/libvips/libvips; platform packages retain their notices |
| braces-safe | MIT-derived bounded fork | vendor/braces-safe/LICENSE and README identify the original source and changes |
| get-pixels-safe | Haven-authored disabled compatibility stub, AGPL-3.0-only | vendor/get-pixels-safe/; this is not the upstream get-pixels implementation |
| PDF watermark plugin | MIT | plugins/pdf-watermark/LICENSE; integrated application remains AGPL |
| Noto Sans CJK SC 2.004 | SIL OFL-1.1; unmodified font | plugins/pdf-watermark/backend/fonts/OFL.txt and COPYRIGHT.txt; Copyright 2014–2021 Adobe |
| Standalone plugin contracts | Apache-2.0 | plugin-sdk/LICENSE and NOTICE; no blanket application linking exception |
| MinIO source build | AGPL-3.0 | Exact commit/archive checksum in infrastructure/minio/Dockerfile; https://github.com/minio/minio |
| Keycloak | Apache-2.0, separate service | https://github.com/keycloak/keycloak |
| PostgreSQL | PostgreSQL License, separate service | https://www.postgresql.org/about/licence/ |
| Redis 7 image | Version-dependent upstream terms; 7.2 and 7.4 differ | https://redis.io/legal/licenses/; inspect the exact image version/digest you deploy |
| Collabora CODE / LibreOffice components | MPL-2.0 and component-specific terms, separate service | https://github.com/CollaboraOnline/online/blob/main/COPYING; image includes its own notices |
| ClamAV / Poppler / OCR native libraries | GPL/LGPL/Apache and component-specific terms | Their upstream notices remain applicable; pinned native sources and checksums are recorded in infrastructure/native-hardening/ |

The source repository does not publish prebuilt container images. If redistributing
images/binaries, retain all component notices and satisfy corresponding-source,
relinking and other applicable obligations for the actual image contents. The
runtime Dockerfiles copy Haven legal notices and the bundled font notices.
Build scripts/source URLs are included; private credentials and project data are not.

Earlier Apache-licensed Haven material retains applicable original grants and
notices at licenses/Apache-2.0.txt. This is not an Apache-only offer of the combined
AGPL application. See LICENSE, NOTICE and docs/LICENSE_EXCEPTION.md.
