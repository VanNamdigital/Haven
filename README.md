# Haven Community Edition (Haven CE)

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22.x-brightgreen.svg)](https://nodejs.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose%20v2-blue.svg)](https://www.docker.com/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

**Haven Community Edition (Haven CE)** is an open-source, self-hosted Common Data Environment for construction project teams, with a shared drive and document management foundation. Built for sovereign on-premise deployments, Haven combines an intuitive cloud drive experience with native real-time Office document editing, ClamAV antivirus scanning, multi-language OCR search, and an extensible offline Plugin & Preset engine.

**Public trial:** clone [VanNamdigital/Haven](https://github.com/VanNamdigital/Haven)
and use the local Docker quickstart below. The included account/password is for
your own localhost installation; it does not grant access to a shared public demo.
Use synthetic documents while evaluating, and configure real credentials/backups
before storing project records. Contributions and reproducible bug reports are welcome.

## See Haven CE in action

Real Haven CE screen recordings from an English demonstration project. Each video
is 26 seconds, vertical 1080 × 1920, with English narration and captions.

| Stop Chasing “Final” | Your Project. Your Data. |
| :---: | :---: |
| [<img src="docs/media/posters/stop-chasing-final.jpg" alt="Haven CE: Stop Chasing Final video preview" width="220">](https://github.com/VanNamdigital/Haven/releases/download/media-2026-12-08/Haven_CE_01_Stop_Chasing_Final.mp4) | [<img src="docs/media/posters/your-project-your-data.jpg" alt="Haven CE: Your Project Your Data video preview" width="220">](https://github.com/VanNamdigital/Haven/releases/download/media-2026-12-08/Haven_CE_02_Your_Project_Your_Data.mp4) |
| [Download MP4](https://github.com/VanNamdigital/Haven/releases/download/media-2026-12-08/Haven_CE_01_Stop_Chasing_Final.mp4) | [Download MP4](https://github.com/VanNamdigital/Haven/releases/download/media-2026-12-08/Haven_CE_02_Your_Project_Your_Data.mp4) |

Explore [the videos and real system screenshot gallery](docs/media/README.md):
BIM viewing, published documents, project organizations/teams and publication approval.

[![Haven CE BIM viewer with a demonstration coordination model](docs/media/images/bim-viewer.png)](docs/media/README.md#real-system-screenshots)

---

## 🌟 Key Capabilities

* 🛡️ **Complete Data Sovereignty**: 100% self-hosted on your own hardware, virtual machines, or local cloud. Zero telemetry, zero external third-party cloud dependencies.
* 🏗️ **Turnkey Common Data Environment (CDE)**: Out-of-the-box workflow presets for **ISO 19650** (WIP ➔ SHARED ➔ PUBLISHED ➔ ARCHIVED), featuring automated document naming validation and customizable project metadata schemas.
* 📬 **Engineering Transmittals & RFIs**: Formal document delivery tracking, review approval cycles, recipient acknowledgments, and technical issue management.
* 💧 **Automated PDF Watermarking**: High-performance background queue for stamping confidential document markings, user identity, and download timestamps directly into PDFs.
* 📁 **Enterprise Cloud Drive**: Fast chunked uploads for large files, version history tracking with rollback, personal and shared storage quota pools, and password-protected public share links with expiration.
* 📝 **Real-Time Office Editing**: Collaborative editing of Word (`.docx`), Excel (`.xlsx`), and PowerPoint (`.pptx`) documents directly in your browser powered by native **Collabora Online (WOPI)** integration.
* 🔍 **Multi-Language OCR & Full-Text Search**: In-depth document text extraction and search powered by PostgreSQL and Tesseract OCR supporting **English, Vietnamese, Russian, and Chinese** (`vie+eng+rus+chi_sim`).
* 💬 **Contextual Collaboration**: Threaded comments on files, document issue tracking, member permissions, and live WebSocket push notifications.
* 🧼 **Safe Deletion & Legal Hold**: Regulated trash lifecycle with grace periods, storage quota reclamation upon hard purge, and strict protection against deleting files under **Legal Hold**.
* 🧩 **Offline Plugin & Preset Engine**: Extensible architecture via `@haven/plugin-sdk` and standard `.tgz` packages that compile cleanly into the platform without modifying core source code.

---

## 🏗️ Repository Architecture

Haven CE is organized as an npm workspaces monorepo:

| Directory | Role | Technologies |
| :--- | :--- | :--- |
| **`backend/`** | REST API, RBAC, file storage pipeline, sharing, audit chain, background workers | NestJS 11, TypeScript, TypeORM, PostgreSQL 16, MinIO S3, BullMQ, Redis |
| **`frontend/`** | Modern Single Page Application (SPA) client | React 18, Vite 8, TypeScript, TailwindCSS, Zustand |
| **`infrastructure/`** | Docker Compose configurations, Keycloak realm bootstrap, Nginx reverse proxy | Docker Compose v2, Keycloak 26, Collabora Online, ClamAV |
| **`plugin-sdk/`** | Official contract, manifest schema, and type definitions for building plugins | TypeScript, JSON Schema |
| **`scripts/`** | Offline packaging CLI (`haven-plugin.mjs`), verification, and export tooling | Node.js ESM |
| **`docs/`** | Architecture guides, plugin guides, and open-core distribution guidelines | Markdown |

---

## MVP and local development

### Chạy nhanh bản dùng thử bằng image có sẵn

Xem [hướng dẫn cài local](docs/LOCAL_TRIAL.md). Chỉ cần Git + Docker/Compose,
không cần cài npm hoặc tự build OCR/MinIO. Image hiện hỗ trợ Linux amd64.

```powershell
git clone https://github.com/VanNamdigital/Haven.git
cd Haven
powershell -ExecutionPolicy Bypass -File scripts/trial.ps1
```

Linux/macOS x86-64: `sh scripts/trial.sh`. Mở <http://localhost:5180>, đăng nhập
`smoke@example.test` / `admin` trên máy riêng. Chọn preset ISO/TCVN **v2.1.0**,
đăng ký các tổ chức/nhóm và phân công người duyệt trước khi thử phát hành.

Preset v2.1 bổ sung CDE nhiều bên: WIP giới hạn trong nhóm tạo lập; kiểm tra
chia sẻ theo nhóm; bên chủ trì cho phép phát hành; bên giao nhiệm vụ chấp nhận.
Các biểu mẫu và hướng dẫn có Việt/Anh/Nga/Trung. Xem
[đối chiếu flow với tiêu chuẩn và phạm vi triển khai](docs/CDE_STANDARDS_TRACEABILITY.md).

### Phát triển và build từ source

Haven CE serves project owners, design consultants and contractors who need to plan, review, release and hand over construction information. The verified MVP includes real Keycloak login, workspace/folder management, antivirus-gated persistent uploads/downloads, project organizations and discipline teams, permissions, comments, information requirements, TIDP/MIDP planning, independent staged approvals, immutable releases and accepted handover packages.

Choose the **ISO 19650 v2** or **CDE xây dựng Việt Nam — TCVN 14177 v2** preset when creating a project. Follow the [Vietnamese CDE user guide](docs/CDE_MVP_GUIDE.md) for roles and the complete business flow. PostgreSQL and MinIO volumes hold real data; the smoke fixtures are clearly named test projects, not a storage simulation.

Office editing, BIM conversion and OCR remain existing additional modules. Their complete user journeys are outside this MVP signoff. Presets are configurable project conventions, not certification or a substitute for contractual requirements or legal digital signatures. See [current validation](docs/MVP_VALIDATION.md) and [public release review](docs/PUBLIC_RELEASE_REVIEW.md) for tested scope and limitations.

Requirements: Git, Node.js 22.12+ (tested with 22.22), npm 11.21+, Docker with Linux containers and Compose 2.24.4+ (`!override` support). Allow at least 8 GB RAM for Docker, preferably 12 GB, and sufficient disk/network access for images and first-time native builds. The worker builds OCR libraries from pinned sources, so the first build can take several minutes. No Cloudflare account is needed locally.

Run from the repository root. The public trial distribution has no private submodule requirement.

```sh
npm ci
```

Create only the development environment file. On PowerShell:

```powershell
Copy-Item .env.example infrastructure/.env.dev
```

On POSIX shells the equivalent is `cp .env.example infrastructure/.env.dev` (the PowerShell command was used during validation). Do not overwrite an existing configured environment file.

```sh
docker compose -p haven-mvp -f infrastructure/docker-compose.yml -f infrastructure/docker-compose.dev.yml --env-file infrastructure/.env.dev config --quiet
docker compose -p haven-mvp -f infrastructure/docker-compose.yml -f infrastructure/docker-compose.dev.yml --env-file infrastructure/.env.dev up -d --build api worker frontend
```

Open http://localhost:5180 and click **Sign in**. The development seed creates `smoke@example.test` with password `admin`. These are disposable local credentials. You can change `DMS_E2E_EMAIL` / `DMS_E2E_PASSWORD` before first startup. Keycloak admin console: http://localhost:8080 (`admin` / `admin` locally); API docs: http://localhost:3000/docs; health: `/health/live`, `/health/ready`; captured development mail: http://localhost:8025.

Try the main flow:

1. Sign in. Open **My files**; the first login creates your personal workspace and root folder.
2. Create a folder and open it. Upload a non-empty `.txt` file.
3. Wait for the antivirus status to become clean, refresh the page, and confirm the file remains.
4. Download it and compare its content. Invalid names/empty uploads should show an actionable error; an incorrect login password should be rejected.

Automated real-stack smoke (Chromium must be installed):

```sh
npx playwright install chromium
npm run smoke:health
npm run smoke:api
npm run test:mvp
npm run test:cde
```

`test:mvp` creates a uniquely named test workspace/folder/file in the seeded account, checks wrong-password/invalid-input/unauthenticated requests, verifies a real antivirus scan, reloads the UI and compares downloaded bytes. It leaves that test workspace visible for inspection. `test:cde` requires an administrator test account and creates three fictional participants plus a project; it verifies organization/team forms, review permissions, metadata snapshot invalidation, publication, independent acceptance, receipt and exact PDF bytes in the handover archive. Optional overrides: `DMS_PLAYWRIGHT_URL`, `DMS_API_URL`, `DMS_E2E_EMAIL`, `DMS_E2E_PASSWORD`. Use a disposable test account, not a production user's credentials. Screenshots/results are in ignored `output/mvp/` and `output/cde/`; do not publish auth-state files.

Stop services without deleting data:

```sh
docker compose -p haven-mvp -f infrastructure/docker-compose.yml -f infrastructure/docker-compose.dev.yml --env-file infrastructure/.env.dev stop
```

Never add `down --volumes` unless you intend to permanently delete that stack's data. API and worker require PostgreSQL, Redis, MinIO, Keycloak and ClamAV; readiness also checks Collabora. The default stack includes these services. Development email is captured by MailHog and is not sent to real recipients. E-sign is disabled until a provider is configured. MinIO is built from a checksummed upstream source archive because the original image is no longer publicly pullable; see `infrastructure/minio/Dockerfile`.

Optional host-development path (not exercised in this validation): for frontend hot reload after the stack starts: `npm run dev -- --host 127.0.0.1 --port 5181`. Configure Keycloak redirects and API CORS for this origin. `npm run dev:backend` expects an environment with host-reachable database/Redis/MinIO URLs; the Compose template uses internal Docker service names and cannot be used unchanged for a host backend process.

## HTTPS deployment and Cloudflare Tunnel

See [Cloudflare deployment](docs/CLOUDFLARE_DEPLOYMENT.md) for the supplied hostnames and the distinction between local development and a hardened production installation. Tunnel is opt-in (`--profile tunnel`); it is not needed for a clean local start. `.env.prod` and tunnel tokens are ignored by Git. The production template uses fake placeholders and requires provisioning a separate runtime database role and scoped MinIO credentials before API/worker startup. A production deployment is not equivalent to starting the development stack on a public domain.

---

## 🧩 Extending Haven (Plugins & Presets)

Haven is built to be customized without vendor lock-in:

### 1. Offline Plugins (`.tgz` packages)
Plugins add backend services, custom event handlers, database entities, or frontend UI slots. Plugins are packaged as self-contained `.tgz` archives and installed locally without requiring internet access:

```bash
# Package a plugin authoring folder
npm run plugin -- pack ./my-plugin ./haven-my-plugin-1.0.0.tgz

# Validate archive integrity and manifest schema
npm run plugin -- validate ./haven-my-plugin-1.0.0.tgz

# Install into Haven source tree (writes only to src/generated/)
npm run plugin -- install ./haven-my-plugin-1.0.0.tgz

# Recompile Haven with the new plugin
npm run build
```

Read the full [Community Plugins & Presets Guide](docs/COMMUNITY_PLUGINS.md) and [SDK Operations Runbook](plugin-sdk/OPERATIONS.md).

### 2. Workspaces & Presets (`.preset.json` templates)
Presets configure folder structures, lifecycle states, and approval workflows for specific teams or projects.
* As an administrator, use the **Preset Builder** in the Admin Center to visually design workflows.
* Export your preset to a `.preset.json` file and share it with other Haven instances.
* Import community presets with a single click via **Preset Builder ➔ Import**.

---

## 🤝 Contributing

We welcome community contributions! Please read our [Contributing Guide](CONTRIBUTING.md) to learn how to:
* Set up a local development environment.
* Adhere to coding standards and Conventional Commits.
* Run automated quality gates before opening a Pull Request:
  ```bash
  npm run plugin:verify   # Verify plugin registry integrity
  npm run lint            # Code formatting and lint checks
  npm test               # Backend, frontend types/logic and viewport tests
  npm run build           # Verify production build
  ```

---

## License and third-party components

The combined Haven CE application is **[AGPL-3.0-only](LICENSE)**. You may try,
self-host, modify, redistribute and use it commercially under that license.
When the license requires corresponding source, provide the source of the actual
version you distribute or run, including your modifications and build scripts.
There is no software warranty. See [NOTICE](NOTICE), [third-party notices](THIRD_PARTY_NOTICES.md)
and the [public release review](docs/PUBLIC_RELEASE_REVIEW.md).

xeokit and MinIO retain AGPL; web-ifc retains MPL; the standalone plugin contracts
retain Apache-2.0; the PDF watermark plugin retains MIT; Noto retains OFL-1.1.
Haven cannot waive those authors' rights. [Plugin licensing](docs/LICENSE_EXCEPTION.md)
provides no blanket proprietary-plugin exception. [Branding policy](TRADEMARK.md)
does not restrict the rights granted by the software licenses.


---

## 🔧 Troubleshooting

* **`npm error No workspaces found --workspace=backend`**:
  * Fixed in dev compose by running backend scripts from `/app/backend` without workspace flags. Pull latest compose changes and rebuild.
* **`Bind for 0.0.0.0:5180 failed: port is already allocated`**:
  * Set `FRONTEND_PORT=5174` (or another free port) in `infrastructure/.env.dev`.
  * Ensure Keycloak client `dms-web` allows the same frontend URL in redirect URIs/web origins (`http://localhost:5180/*`).
* **Keycloak shows `Invalid parameter: redirect_uri`**:
  * Frontend origin does not match `dms-web` client redirect URIs. Update Keycloak client `dms-web` to match your browser's exact host (`localhost` or `127.0.0.1`).
* **API returns `401 Unauthorized` for `/auth/me`**:
  * `KEYCLOAK_ISSUER` must match the token issuer (for local dev: `http://localhost:8080/realms/dms`). Ensure audience mapper `dms-api` is configured on Keycloak client `dms-web`.
* **Upload/download URL points to `http://minio:9000` in browser**:
  * Set `MINIO_PUBLIC_ENDPOINT` to a browser-reachable host (e.g. `localhost:9000`). Keep `MINIO_ENDPOINT` as internal host (`minio:9000`).

---

## 🔒 Security Principles

* **Global Authentication**: Authentication is mandatory across all API routes, except explicit public sharing endpoints.
* **Granular RBAC**: Permission checks are verified server-side on every request.
* **Audit Transparency**: All file mutations, permissions, and lifecycle transitions generate immutable audit logs.
* To report security issues, please see [SECURITY.md](SECURITY.md).
