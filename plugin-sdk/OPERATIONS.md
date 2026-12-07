# Offline plugin operations

Plugins are compiled code. Preset import/export transfers configuration only; it never installs packages or grants permissions.

## Author and export a package

Declare each UI module in `modules`. All declared modules require `entrypoints.frontend`. Omit `componentExport` to use its default React export, or name a distinct export for each module:

```json
[
  { "id": "example-panel", "name": "Panel", "componentExport": "Panel" },
  { "id": "example-action", "name": "Action", "componentExport": "Action" }
]
```

Each component accepts `{ workspaceId, config }`. Module IDs are globally unique across packages and cannot use built-in IDs. Backend-only packages with no modules are loaded but do not create selectable UI entries. `configSchema` supports scalar string, boolean, number, integer fields, enums, required fields and `additionalProperties: false`; the server validates preset configuration. Keep supported schemas identical between package and runtime code.

From the repository root run `npm run plugin -- pack <source-directory> <release.tgz>`. Transfer the resulting archive through your approved offline channel. Keep the source manifest, source code, package hash and matching application revision for rebuilds. An archive checksum detects corruption; it does not establish publisher trust.

## Import, build and deploy

The Admin UI also requests isolated builds at an immutable commit. Migration 211 adds build leases and artifact evidence; `scripts/plugin-build-runner.mjs` consumes approved candidates using a digest-pinned offline builder, and returns matching API/worker/frontend catalogs. See [release operations](../infrastructure/release/OPERATIONS.md). Upload/approval/build do not activate running application code.

Super Admin can use **Admin Center → Plugins** to upload a `.tgz` (64 MiB maximum), inspect its manifest/hash, record a publisher review, approve/reject, and download the approved package. Migration `2080000000000-PluginReleaseCandidates` is required. Upload runs bounded structural/integrity inspection without importing package code. Approval authorizes the candidate for a separate reviewed build; it does not activate code in running API/worker/frontend processes. The UI lists the compiled catalog and the latest 100 candidates, with an audit trail on upload/review/download. `npm run plugin -- inspect <release.tgz>` emits the same JSON metadata locally.

1. Review code, licenses, dependencies, endpoint authorization, and deployment migrations before installing. The installer is not a sandbox. Dependencies must already be pinned in the application lockfile; the CLI does not install them.
2. Run `npm run plugin -- validate <release.tgz>` and `npm run plugin -- dry-run <release.tgz>` on a clean build checkout. Neither writes source files.
3. Run `npm run plugin -- install <release.tgz>`. Review `git diff` and commit generated registrations and source. All installer writes remain within `backend/src/generated` and `frontend/src/generated`.
4. Run `npm run plugin:verify`, `npm run test:plugin`, backend/frontend tests, lint and `npm run build`. Missing named exports fail the frontend build. Build deployment images from that same revision.
5. Back up the database. Review and run any new migrations as a deployment operation using `npm run typeorm:migrate -w backend`; application startup does not automatically migrate. Do not run migration rollback as part of package removal.
6. Redeploy/restart API, workers and frontend together. A running process retains its old compiled catalog until restart; installing source on a host cannot hot-load a plugin. Verify `/presets/plugins/catalog` and the preset editor in the deployed build.
7. Enable and configure modules in the workspace preset only after the matching build is live. Confirm the intended role can use the plugin, and that a role without the ordinary endpoint permission/capability cannot.

`PluginModuleAccessService` checks installation and workspace enablement only. Plugin endpoints must still use normal authentication, permission, capability and resource-scope checks. A manifest's `permissions` declaration does not grant authorization.

## Presets moving between builds

Absent modules remain in imported preset data for portability. Runtime resolution excludes them. The editor shows preserved unavailable modules with disabled controls. It additionally excludes server catalog entries whose ID, package ID or version does not match its compiled frontend bundle, and displays a rebuild/redeploy warning. Never delete unavailable preset configuration merely to make a target build accept it.

## Remove or upgrade

Run `npm run plugin -- remove <plugin-id>`, inspect the diff, verify, rebuild, then redeploy/restart all artifacts. Removal moves generated source to `backend/src/generated/plugin-archive/<id>`, records `dataRetained: true`, and removes active registrations. The CLI never connects to the database, executes `down()` or drops tables. Database data remains in place; the archive is a source archive, not a database backup.

For an upgrade, preserve the previous revision/archive, review the new package and forward migrations, run `npm run plugin -- dry-run <release.tgz> --upgrade`, then `npm run plugin -- upgrade <release.tgz>` and follow the full deployment workflow. Upgrade validates collisions against other installed plugins and restores previous source/registries if installation fails. Removal archives are not automatically overwritten. Intentional schema/data deletion requires a separately reviewed deployment migration and retention/legal-hold review. Restore the previous application revision to recover its compiled registrations; a database rollback is a separate decision.
