# Public trial source review — 2026-12-08

## Release scope

Haven CE is a self-hosted construction CDE MVP. Public users can install their own
local stack, sign in with the documented local-only seed account and try the
Drive and CDE workflows. This is not an unrestricted shared demo account.

The release is a reviewed source snapshot, not a mirror of the private development
repository. Internal wiki/research/planning notes, private Git history, the optional
private QA submodule, real environment files, local access details/backups, storage
volumes, auth-state files, node_modules and build output are excluded. The public
snapshot manifest records paths and SHA-256 hashes. The development history remains
intact in the development repository. See RELEASING.md.

## License and attribution findings resolved

- The combined application now declares **AGPL-3.0-only**, matching its integrated xeokit use. The previous Apache-only distribution statement and blanket proprietary-plugin exception were removed. Earlier Apache grants/notices are preserved separately; third-party licenses are not replaced.
- xeokit-convert 1.3.2 has MIT npm metadata but an AGPL actual LICENSE. This release records the discrepancy and follows the actual license text.
- The local get-pixels replacement is a Haven-authored disabled compatibility stub; its accidental UNLICENSED declaration was replaced with AGPL-3.0-only and a license file.
- Standalone plugin contracts retain Apache-2.0 with explicit notices. The PDF watermark plugin retains its declared MIT license with a license file. These do not exempt combined AGPL application code or third-party components.
- Noto Sans CJK SC's embedded font identifies Adobe copyright 2014–2021. The OFL text and copyright/source notice are retained and copied alongside the font in runtime images.
- The old trademark policy's blanket no-rebranding/commercial-permission restrictions were removed. Accurate attribution and endorsement rules remain; the policy does not curtail software-license rights.
- The login footer's Apple/Vision Pro claim and external Google Fonts requests were removed. Appropriate footers say “Developed by VanNamDigital”. Source, license, copyright and warranty information is accessible from About & licenses.

See [third-party notices](../THIRD_PARTY_NOTICES.md), the generated lockfile license
inventory and copied upstream license texts. This is a technical source/license
review; it does not certify ownership of unknown external contributions or every
platform-specific binary. Separate services/native components keep their own terms.
The original release contained source only. The multi-party CDE update adds a
local trial image workflow for API, worker, frontend and MinIO in GitHub Container
Registry. Runtime images retain the applicable license texts. See
[local trial setup](LOCAL_TRIAL.md) and the workflow's acceptance evidence; an image
build is distinct from the full production security/capacity signoff.

## Data and secret review

The old IFC contained a real project/site reference and the Word file contained
personal author metadata. They were replaced by newly generated synthetic geometry
and a synthetic paragraph; originals are retained privately and are not published.
No source-history rewrite was used. The initial public repository carries no private
Git history or the historical client-secret candidate found in the development audit.
Current exported files are scanned for high-confidence private-key/token patterns;
this heuristic does not guarantee recognition of every possible credential.

Only environment templates are included: root `.env.example`, `infrastructure/.env.prod.example` and the blank operator template `infrastructure/release/.env.example`. They contain local-development, fake or empty values, not hosted credentials.
Dependency-author emails and applicable original copyright notices are retained as
required attribution. No test-user credentials, backup, customer document or production secret
is included in the source snapshot.

The product media gallery adds selected screen captures of a dedicated synthetic
demonstration project, with fictional participants and generated model/document
data. Only the finished promotional videos, preview images and four selected
system screenshots are published. Browser auth-state files, demo account passwords,
raw recording sessions and internal render/debug output remain excluded. Videos
are separate GitHub release assets; reviewed images and their manifest are in
`docs/media/`.

## Code and verification scope

The backend retains authenticated routes, workspace permissions, transactional
directory audits, registered-team guards and immutable snapshot approvals. Existing
backend, frontend, real-database and end-to-end checks are used; no storage/API mock
replaces the product path. See [MVP validation](MVP_VALIDATION.md).

Remaining evaluation limits: configure real SMTP, production monitoring and off-host
backup/restore drills before using the system as the only project record. Complete
Office/BIM/OCR acceptance and production capacity/security signoff remain separate.
The supplied presets support project conventions; they are not certified ISO/TCVN
compliance or legal digital signatures.

Preset presentation was additionally reviewed for four-locale names/descriptions and Vietnamese metadata/workflow labels. Only translations change: operational IDs, rules and existing project snapshots remain stable. Tests verify both source-matching custom-text fallback and database migration idempotency/custom translation preservation.
