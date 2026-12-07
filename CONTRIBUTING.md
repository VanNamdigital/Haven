# Contributing to Haven Community Edition

Thank you for your interest in contributing to **Haven Community Edition (Haven CE)**!

Haven is an open-source, privacy-first Cloud Workspace and Document Management System built for sovereign on-premise and local-cloud deployments. We welcome contributions from developers, designers, translators, and technical writers.

---

## 1. Prerequisites

Before setting up Haven locally, ensure you have:
* **Node.js**: v22.x (LTS recommended)
* **npm**: v11.x (as specified in root `package.json`)
* **Docker & Docker Compose**: v2.24.4+ (`!override` support) (for local database, MinIO S3, Keycloak, and Collabora containers)
* **Git**: v2.30+

---

## 2. Local Development Workflow

### Step 1: Fork and Clone
```bash
git clone https://github.com/<your-username>/haven.git
cd haven
```

### Step 2: Install Dependencies
```bash
npm ci
```

### Step 3: Configure Environment
Copy the tracked local development template:
```bash
cp .env.example infrastructure/.env.dev
```
*(Optional: If port 5180 is already in use on your system, adjust `FRONTEND_PORT` in `infrastructure/.env.dev`)*.

### Step 4: Launch Dev Infrastructure
Start the supporting services (PostgreSQL, MinIO, Redis, Keycloak, ClamAV, Collabora) and applications:
```bash
docker compose -f infrastructure/docker-compose.yml -f infrastructure/docker-compose.dev.yml --env-file infrastructure/.env.dev up -d --build
```

Access points:
* **Frontend Web App:** `http://localhost:5180` (or your configured `FRONTEND_PORT`)
* **Backend REST API & Swagger:** `http://localhost:3000/docs`
* **Health Probes:** `http://localhost:3000/health/live` and `http://localhost:3000/health/ready`
* **Keycloak Identity Console:** `http://localhost:8080` (Realm: `dms`)

---

## 3. Core Architecture & Design Principles

When contributing code, please adhere to these core rules:

1. **Strict Core Independence:**
   * Haven CE core must remain generic and self-contained. Do not hardcode domain-specific industry logic (such as specific regional construction decree rules or proprietary schemas) into the core Drive engine.
   * Add specialized behaviors through the **Preset Engine** or as independent **Plugin Packages**.
2. **The Non-Bypass Security Principle:**
   * Global authentication is required on all non-public routes.
   * Authorization checks are enforced server-side via NestJS guards and permission metadata.
   * Never return synthetic "success" on failed security or antivirus scans.
   * Every critical document lifecycle event must produce an immutable audit log entry.
3. **Safe Storage & Integrity:**
   * All file operations require SHA-256 hash calculation.
   * Hard deletion of storage blobs is only permitted when unreferenced and cleared of legal hold constraints.
4. **Synthetic Test Data Only:**
   * Never commit proprietary documents, customer data, API keys, private keys, or environment secrets to Git. Always use synthetic fixtures located in `test-fixtures/`.

---

## 4. Quality Gates & Testing

Before submitting a Pull Request, all automated quality gates must pass locally:

```bash
# 1. Verify architecture boundaries
npm run arch-guard -w backend

# 2. Verify plugin registry integrity
npm run plugin:verify

# 3. Code formatting and linting
npm run lint

# 4. Run backend and frontend logic tests
npm run test:logic

# 5. Run full community automated test suite
npm test

# 6. Verify clean production build
npm run build
```

---

## 5. Git Commit & Pull Request Guidelines

* **Branch Naming:** Use clear branch names like `feat/add-thumbnail-worker`, `fix/quota-calculation`, or `docs/update-guide`.
* **Commit Messages:** Follow the [Conventional Commits](https://www.conventionalcommits.org/) convention:
  * `feat:` A new feature or user-facing enhancement.
  * `fix:` A bug fix.
  * `docs:` Documentation-only changes.
  * `test:` Adding or updating tests.
  * `refactor:` Code change that neither fixes a bug nor adds a feature.
* **Pull Request Checklist:**
  * [ ] Description clearly explains the motivation and technical changes.
  * [ ] Unit/integration tests added or updated for new functionality.
  * [ ] `npm run arch-guard -w backend`, `npm run lint`, and `npm test` pass with zero errors.
  * [ ] Documentation updated if public interfaces or environment variables changed.

---

## 6. Developing Community Plugins & Presets

Want to extend Haven without modifying Core?
* Check out the [Community Plugins & Presets Guide](docs/COMMUNITY_PLUGINS.md).
* Review the [Plugin SDK Operations Runbook](plugin-sdk/OPERATIONS.md).
* Read the [Haven plugin licensing guide](docs/LICENSE_EXCEPTION.md) to understand licensing freedoms for third-party extensions.

---

## 7. Security Disclosures

To report security vulnerabilities, please refer to our [Security Policy](SECURITY.md). Do not submit suspected vulnerabilities to public GitHub issues.
