# Audit integrity rollout

Migration: `AuditChainIntegrity2030000000000`. API and worker startup in production
now checks for a non-owner runtime role without audit UPDATE/DELETE/TRUNCATE or
administrative privileges. Applying an image with the existing superuser URL will
fail startup explicitly. Migration jobs continue to use the separate admin URL.

The same release also includes `VersionRetentionCleanup2040000000000`: it adds
the pending-retention marker and durable cleanup intents. Apply both migrations
before switching API/worker images, then rerun grants for the new table. A cleanup
intent must remain until storage deletion and quota changes commit together;
never clear pending markers manually after a partial deletion. Older images do
not enforce the pending marker, so rollback requires stopping cleanup workers
and resolving/rehearsing pending-intent compatibility on staging first.

`QuarantineCleanup2050000000000` is also required by this release. It adds durable
original/temp/quarantine deletion targets and `file_versions.quota_released_at`.
API and worker both drain this queue; use the same revision and runtime grants.
The marker records a committed release of quota after a deferred infected scan;
staging objects were never charged. Historical infected final versions without
the marker fail deletion with `QUARANTINE_ACCOUNTING_UNVERIFIED`, and missing
quarantine targets fail with `QUARANTINE_TARGET_UNVERIFIED`. Reconcile their
scan/reservation/storage/accounting evidence on staging and document any data
repair before rollout; do not blanket-backfill markers or bypass the check.
Keep pending intents and markers during recovery. Admin deletion returns
`pending: true, deleted: false` after storage/commit failure and retries later.
Scan promotion/quarantine-move recovery is still a separate unfinished gate;
this queue does not certify all scan job failure paths.

1. Snapshot/backup database and audit evidence into restricted backup storage.
   Run `node scripts/audit-history-report.mjs` before rollout and retain the report.
2. Run migrations on staging using the owner/migration role. This migration adds
   version/order metadata and append-only triggers without rewriting old payloads
   or hashes. The user foreign key is removed to preserve hashed user identities.
3. Run `runtime-role.sql` as the owner with a new role name. Provision LOGIN/password
   through a secret store or `psql \password`; never put the password in Git,
   command arguments, terminal output or the runtime-role SQL file. Confirm the
   role is not a member of an owner/admin role and is not the database owner.
4. Set `DATABASE_RUNTIME_URL` for API and worker in production Compose. Retain the
   owner credentials only for migration/backup/provisioning services. Run grant
   provisioning again after migrations introduce new tables or sequences.
5. Stop old API/worker writers during the schema/image switch; deploy matching
   builds. New rows use canonical hash version 2 and a sequence for ordering.
6. Verify startup checks, insertion and append-only restrictions, history report,
   exports, and all critical workflows with runtime permissions on staging.
7. Deploy only after staging/release gates and backup readiness. Do not roll back
   by rewriting audit rows or executing a destructive down migration. Old images
   may not understand new canonical hashes; rehearse the compatibility procedure.

Existing history remains visible as version 1. JSONB discarded insertion order
when old hashes were written, and global links may cross workspace chains. The
new code cannot recover lost serialization ordering or silently legitimize old
hashes. Keep verification failures and the read-only report as evidence. A future
checkpoint/legacy segment policy requires an explicit evidence-preserving design;
it is not implemented by this migration.

The trigger is defense against normal SQL mutations, not protection from a DBA
who can disable it. Independent immutable snapshots/checkpoints are needed for
that threat model. Registry audit success also does not certify the historical
audit or deployed role; these are independent release gates.

Migration 206 also creates the unique file index required by search UPSERT.
It locks the rebuildable `search_documents` table and retains its latest row
per duplicate file ID; original files, source metadata and audit are unchanged.
Rehearse its locking/duration on staging at the target search-index size before
rollout. Deploy the CLEAN-only scan policy, workers and search guards together.
Native image evidence must match the exact API/worker/frontend revision; retain
unfiltered scanner reports and verified backport evidence from the CI job.
