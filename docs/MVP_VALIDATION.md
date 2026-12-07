# MVP validation — 2026-12-07

The application was validated on Windows with Docker Linux containers, Node 22.22
and npm 11.21. The public trial uses the existing React/NestJS/PostgreSQL/MinIO/
Keycloak stack. Required infrastructure is real; storage and approval results are
not mocked. See README for installation and CDE_MVP_GUIDE.md for the business flow.

| Check | Observed result before release packaging |
| --- | --- |
| Dependency installation | Clean `npm ci` succeeds; 885 packages; npm audit zero findings |
| Build and typecheck | Backend/frontend builds and frontend source/test types pass |
| Lint | No errors; four existing warnings in admin-user and React hook dependencies |
| Backend tests | 91 suites / 483 tests pass |
| Frontend tests | 16 logic tests and six viewports pass |
| Architecture / plugin registry | `npm run arch-guard -w backend`, `npm run plugin:verify`, `npm run test:plugin` pass |
| Security gate | `npm run audit:security` passes, including local braces-fork regression |
| Database integration | `npm run test:cde-activation`: 13 checks; audit integrity: 26 checks |
| PDF/storage integration | Real MinIO, PDF watermark, quarantine/trash retry and quota/accounting checks pass |
| Drive browser/API | Real login and wrong-password rejection, workspace/folder, upload, ClamAV clean, UI reload, exact download bytes, invalid input and unauthenticated rejection pass |
| CDE browser/API | UI project/template/directory forms, four users, requirements/plan, comments, independent approval, stale metadata reapproval, publication, acceptance, receipt and exact PDF in TAR handover pass |
| Clean installation | Isolated source directory, new DB/storage/Keycloak volumes, Docker builds/start and both real workflows pass |
| Existing hosted deployment | Five HTTPS origins and readiness pass; pre-migration records retained; Drive and CDE smokes pass |
| Synthetic IFC fixture | Worker converter successfully produces an XKT model with real geometries/triangles |

The final public source export is checked again after packaging; the release record
below states the outcome. Existing xeokit/wasm/CommonJS/bundle-size warnings remain.
An offline/static source/license scan does not certify complete supply-chain or legal
compliance. GitHub CI status must be read from the public repository's Actions tab;
local success is not a claim that a remote CI run has already succeeded.

The test stacks are disposable and use synthetic data. Real deployment credentials,
operator access details and backups are intentionally excluded. Do not use localhost
seed credentials on an Internet-facing installation. See PUBLIC_RELEASE_REVIEW.md
and THIRD_PARTY_NOTICES.md for license and publication scope.

Catalog i18n additionally verifies names/descriptions for ISO 19650 and TCVN 14177 in all four locales, source-matching fallback for custom text, idempotent translation migration and preservation of existing project snapshots/rules/metadata. Viewport tests also cover the actionable authentication-recovery screen when infrastructure is absent; real authentication remains mandatory in Drive/CDE smoke.

## Public trial packaging verification — 2026-12-08

The isolated public export installed with npm ci (zero audit findings), built API/worker/frontend/migrations and initialized its own new volumes. Drive/branding/About smoke passed; the final CDE smoke additionally switched all four UI locales, verified both preset names/descriptions, then completed the full approval/acceptance/handover flow (17.0 seconds locally). Final npm test passed all 483 backend, 16 logic and six viewport checks; the synthetic IFC converter produced a 1,471-byte XKT with real geometry. The final public source manifest and GitHub revision are verified during publication; see the repository commit and Actions for remote status.
