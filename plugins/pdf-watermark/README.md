# PDF watermark capability

This package is installed in this checkout through the offline installer. Enable `watermark` in a workspace preset, set `watermarkText`, and optionally select `opacity` (20, 30, 40, or 50; default 30). It applies to PDF preview and downloadable derivatives, including public links. Non-PDF files are outside this policy.

In Admin Center → Presets, clone a system preset if needed, edit UI Modules, configure Watermark and save. For a draft, click **Publish** in the catalog. Editing a published preset creates a new published version and archives the previous version. Existing workspaces keep their frozen configuration until a workspace administrator selects **Áp dụng / áp dụng lại preset** in Workspaces → Settings or expands that workspace in Admin Center → Workspaces. Select the published version and acknowledge the configuration replacement. Applying resets workspace preset overrides and synchronizes preset metadata fields; existing files remain. The UI refreshes the resolved configuration after success. Global super-admin access does not replace the existing workspace-administrator permission required by the binding API.

Deployment requires the core `2020000000000-FileDerivatives` and `2070000000000-WatermarkDeliveryIdentity` migrations, matching API/worker/frontend builds, Redis and processed object storage. Run `npm run typeorm:migrate -w backend` in the normal deployment migration job before starting the updated application. Run workers with `JOB_WORKER_ENABLED=true`. The installer does not enable watermark on existing workspaces.

Templates support `{workspace}`, `{recipient}`, `{issuedAt}` and `{identitySource}`. Example: `{workspace} | {recipient} | {issuedAt}`. Names come from the authenticated database identity; a public link uses `Public link <id>`, rather than claiming an anonymous visitor's personal name. Timestamps use Asia/Saigon (`+07:00`). A plain legacy label automatically appends recipient and timestamp. Template length is limited to 240 Unicode characters; unknown placeholders and control characters are rejected. Issuance text/time are persisted before queuing, shared by preview/download/range retries for 24 hours, and renewed when expired.

On the first request the API queues a derivative and returns `WATERMARK_PENDING` (503). Preview status reports processing; retry after the worker finishes. Public download limits are consumed only after derivative bytes are available. Completed derivatives use the same bytes for preview, download and byte ranges for a given audience. User and public-link audiences have separate cache identities, further partitioned by workspace, immutable version, text, opacity and renderer revision. No transformation runs on the HTTP request event loop.

Core reads the stored preset policy even if the plugin is removed. Missing renderer, failed job, invalid policy, scan/promotion block or missing derivative cannot fall back to an original. WOPI serves derivative bytes and denies PDF editing while watermark is required. Thumbnail and model routes reject protected PDFs until a suitable watermarked alternate representation exists. Authorization, public passwords/expiry/revocation and download policy continue to run before delivery.

The renderer uses PDF-LIB/fontkit and bundled Noto Sans CJK SC (SIL Open Font License) in a child Node process, with a 256 MiB heap limit, 30-second deadline, one render at a time per worker, maximum input 32 MiB and maximum 500 pages. The font hash is checked and subset embedding supports Vietnamese, Russian and simplified/traditional Chinese. Missing glyphs, invalid/encrypted PDFs and excessive text fail closed. The font/template/renderer revision participates in cache identity. These are operational bounds, not a promised latency SLA. The derivative rewrites the PDF and cannot preserve validity of an existing digital signature; retain the immutable signed original for signing/evidence workflows. A visible watermark is not DRM.

Derivatives are disposable cache objects, not original versions or signing evidence. Core registers each object before writing, retains records across crashes, and uses row locks to serialize publication and cleanup. Workers clean expired (24-hour) or deleted-source cache objects once per minute, retrying failed object deletion. This cleanup remains loaded after plugin removal. Legal holds continue to protect originals; expiring a reproducible cache does not remove original evidence. Cache bytes are operational overhead, not attributed to user upload quota.

Optional integration verification (deferred for the implementation-only request on 2026-10-04):

```sh
npm run plugin:verify
npm run test:plugin
npm run test:watermark
```

The integration test builds backend code and creates disposable PostgreSQL/Redis/MinIO containers on random localhost ports. It applies real migrations and verifies actual queue rendering, original integrity, delivery ranges, WOPI, public password/download-limit checks, changed policy, scan/deletion blocks, missing renderer/object and cleanup. It removes only the containers it created. Inspect `output/watermark/watermarked.pdf` for the visual fixture. Full application authentication/browser deployment acceptance remains part of rollout verification.
