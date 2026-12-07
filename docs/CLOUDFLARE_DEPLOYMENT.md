# Cloudflare Tunnel deployment

The supplied tunnel routes are:

| Public hostname | Docker origin |
| --- | --- |
| `haven.vannamdigital.top` | `http://dms-frontend:80` |
| `api-haven.vannamdigital.top` | `http://dms-api:3000` |
| `auth-haven.vannamdigital.top` | `http://dms-keycloak:8080` |
| `office.vannamdigital.top` | `http://dms-collabora:9980` |
| `s3-haven.vannamdigital.top` | `http://dms-minio:9000` |

Compose preserves these service network aliases. The connector must join the same Docker network as the application. A healthy connector alone does not prove any origin is healthy. DNS, tunnel credentials and hostname routes are configured in Cloudflare, outside this repository.

For a new installation, copy `infrastructure/.env.prod.example` to an ignored environment file and replace all placeholders. Set the web, API, Keycloak issuer/base URL and Collabora public URL to the HTTPS hosts above. `KEYCLOAK_HOSTNAME` must be the full external auth URL; API JWKS/admin URLs remain internal `http://keycloak:8080`. Keycloak client `dms-web` must allow the exact web origin in redirect URIs/web origins. Configure a confidential introspection client for production realtime authorization.

Provision a non-owner runtime PostgreSQL role using `infrastructure/database/runtime-role.sql` after migrations, then set its separate password securely. Provision the four MinIO buckets/versioning with storage admin credentials; generate the scoped runtime policy with `scripts/minio-runtime-policy.mjs`, create a separate runtime user, and attach that policy. API/worker must use the separate runtime credentials and `MINIO_MANAGE_BUCKETS=false`. Never bypass the runtime role or audit protection checks to make readiness green.

Use `docker compose ... config --quiet` to validate without printing resolved secrets. Start services explicitly; add `--profile tunnel` only when you intend to start the repository's connector. An existing connector attached to multiple projects should be retained and attached to this app network instead of replaced. Do not publish the development seed account or its default password.

For an existing installation, retain its Compose project name, original data volumes,
credentials and connector network. Back up PostgreSQL and MinIO first. Apply additive
migrations, reapply the runtime-role grants for new tables, then update the application
images. Never replace a working environment with example credentials or recreate
volumes to bypass startup errors. Keep operator-specific overrides/access details outside Git.

Observed validation scope is recorded in [MVP validation](MVP_VALIDATION.md). Production readiness additionally requires real outbound email (the current local MailHog is only a sink), independent backup storage and restore drills, and deployment-specific image/security review. MVP verification does not certify those operations.
