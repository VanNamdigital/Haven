import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { DataSource, IsNull } from "typeorm";
import { checkProjectDirectory } from './check-project-directory.mjs';
import { checkCdePresentation } from './check-cde-presentation.mjs';
import { checkMultiPartyCde } from './check-multi-party-cde.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
require("reflect-metadata");
const load = (file) => require(path.join(root, "backend/dist", file));
const E = load("entities");
const { entities } = load("modules/database/entities.registry");
const { MIGRATIONS } = load("migrations");
const { AuditService } = load("modules/audit/audit.service");
const { CapabilitiesService } = load(
  "modules/capabilities/capabilities.service",
);
const { PresetBindingService } = load(
  "modules/platform/presets/preset-binding.service",
);
const { PresetEngineResolver } = load(
  "modules/platform/presets/preset-engine-resolver.service",
);
const { emptyPresetSchema } = load("modules/platform/presets/preset-types");
const { WorkspaceAccessService } = load(
  "modules/workspaces/workspace-access.service",
);
const { CapabilityResourceWorkspaceRegistry } = load(
  "common/resource-workspace/resource-workspace.registry",
);
const { InformationManagementService } = load(
  "modules/platform/information-management/information-management.service",
);
const { ApprovalExecutorService } = load(
  "modules/platform/workflow-runtime/approval-executor.service",
);
const container = `haven-cde-check-${process.pid}-${randomUUID().slice(0, 8)}`;
const docker = (...args) =>
  execFileSync("docker", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
let owner, runtime;
let started = false;
const checks = [];
try {
  docker(
    "run",
    "-d",
    "--rm",
    "--name",
    container,
    "-p",
    "127.0.0.1::5432",
    "-e",
    "POSTGRES_PASSWORD=cde-test",
    "-e",
    "POSTGRES_DB=cde_test",
    "postgres:16-alpine",
  );
  started = true;
  const port = docker("port", container, "5432/tcp").split(":").at(-1);
  owner = new DataSource({
    type: "postgres",
    url: `postgres://postgres:cde-test@127.0.0.1:${port}/cde_test`,
    entities,
    migrations: MIGRATIONS,
    synchronize: false,
  });
  for (let attempt = 0; ; attempt++) {
    try {
      await owner.initialize();
      break;
    } catch (error) {
      if (attempt >= 100) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  await owner.runMigrations();
  execFileSync(
    "docker",
    [
      "exec",
      "-i",
      container,
      "psql",
      "-U",
      "postgres",
      "-d",
      "cde_test",
      "-v",
      "runtime_role=haven_runtime",
      "-f",
      "-",
    ],
    {
      input: readFileSync(
        path.join(root, "infrastructure/database/runtime-role.sql"),
      ),
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
  await owner.query("ALTER ROLE haven_runtime LOGIN PASSWORD 'runtime-test'");
  runtime = new DataSource({
    type: "postgres",
    url: `postgres://haven_runtime:runtime-test@127.0.0.1:${port}/cde_test`,
    entities,
    synchronize: false,
  });
  await runtime.initialize();
  const repo = (entity) => runtime.getRepository(entity);
  const audit = new AuditService(repo(E.AuditLogEntity), runtime);
  const user = await repo(E.UserEntity).save({
    keycloakId: randomUUID(),
    email: "cde@example.test",
    name: "CDE test",
  });
  const other = await repo(E.UserEntity).save({
    keycloakId: randomUUID(),
    email: "other@example.test",
    name: "Other test",
  });
  const workspace = await repo(E.WorkspaceEntity).save({
    name: "Existing drive",
    type: "project",
    createdBy: user.id,
    solutionProfileKey: "simple_drive",
  });
  await repo(E.WorkspaceMemberEntity).save({
    workspaceId: workspace.id,
    userId: user.id,
    role: "owner",
  });
  const access = new WorkspaceAccessService(
    ...[
      E.WorkspaceMemberEntity,
      E.ShareEntity,
      E.FileAclEntity,
      E.FileEntity,
      E.FolderEntity,
      E.PublicLinkEntity,
      E.WorkspaceCustomRoleEntity,
      E.WorkspaceEntity,
      E.SpecialAccessRequestEntity,
    ].map(repo),
    audit,
    new CapabilityResourceWorkspaceRegistry(),
  );
  const caps = new CapabilitiesService(
    repo(E.CapabilityEntity),
    repo(E.WorkspaceCapabilityEntity),
    repo(E.WorkspaceEntity),
    audit,
  );
  const bindings = new PresetBindingService(
    repo(E.WorkspacePresetBindingEntity),
    repo(E.WorkspaceEntity),
    repo(E.PresetDefinitionEntity),
    runtime,
    audit,
  );
  const oldPreset = await repo(E.PresetDefinitionEntity).save({
    key: "activation_test",
    name: "Old preset",
    semver: "1.0.0",
    schema: emptyPresetSchema(),
  });
  const oldBinding = await bindings.bind({
    workspaceId: workspace.id,
    presetId: oldPreset.id,
    boundBy: user.id,
  });
  const iso = await repo(E.PresetDefinitionEntity).findOneByOrFail({
    key: "iso_19650_cde",
    semver: "2.0.0",
  });
  await repo(E.MetadataSchemaEntity).save({
    workspaceId: workspace.id,
    fieldKey: "custom_reference",
    fieldLabel: "Custom",
    fieldType: "text",
    source: "WORKSPACE",
  });
  await caps.updateWorkspaceCapability(user, workspace.id, "review", {
    mode: "READ_ONLY",
    configuration: { custom: true },
  });
  const assignment = await repo(E.WorkspaceCapabilityEntity).findOneByOrFail({
    workspaceId: workspace.id,
  });
  const apply = () =>
    bindings.bind({
      workspaceId: workspace.id,
      presetId: iso.id,
      solutionProfile: "construction_cde",
      boundBy: user.id,
    });

  await owner.query(
    `CREATE FUNCTION reject_profile_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='workspace.solution_profile.update' THEN RAISE EXCEPTION 'test audit unavailable'; END IF; RETURN NEW; END $$`,
  );
  await owner.query(
    "CREATE TRIGGER reject_profile_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION reject_profile_audit()",
  );
  await assert.rejects(apply, /test audit unavailable/);
  assert.equal(
    (await repo(E.WorkspaceEntity).findOneByOrFail({ id: workspace.id }))
      .solutionProfileKey,
    "simple_drive",
  );
  assert.equal(
    (await bindings.getActiveBinding(workspace.id)).id,
    oldBinding.id,
  );
  assert.equal(
    await repo(E.WorkspacePresetBindingEntity).countBy({
      workspaceId: workspace.id,
    }),
    1,
  );
  assert.equal(
    await repo(E.MetadataSchemaEntity).countBy({
      workspaceId: workspace.id,
      deletedAt: IsNull(),
    }),
    1,
  );
  checks.push(
    "audit failure rolls back binding, profile and metadata together",
  );
  await owner.query("DROP TRIGGER reject_profile_audit ON audit_logs");
  await owner.query("DROP FUNCTION reject_profile_audit()");

  const applied = await apply();
  assert.equal(
    (await repo(E.WorkspaceEntity).findOneByOrFail({ id: workspace.id }))
      .solutionProfileKey,
    "construction_cde",
  );
  assert.equal((await bindings.getActiveBinding(workspace.id)).id, applied.id);
  assert.equal(
    await repo(E.MetadataSchemaEntity).countBy({
      workspaceId: workspace.id,
      deletedAt: IsNull(),
    }),
    iso.schema.metadataSchema.length + 1,
  );
  assert.deepEqual(
    await repo(E.WorkspaceCapabilityEntity).findOneByOrFail({
      id: assignment.id,
    }),
    assignment,
  );
  const effective = await caps.getEffectiveCapabilities(workspace.id);
  assert.equal(
    effective.find((capability) => capability.key === "review").mode,
    "READ_ONLY",
  );
  for (const key of ["workflow", "approval", "transmittal", "issues"])
    assert.equal(
      effective.find((capability) => capability.key === key).mode,
      "ACTIVE",
    );
  assert.equal((await audit.verifyChain()).valid, true);
  checks.push(
    "CDE activation preserves explicit capability overrides and custom metadata, with a valid audit chain",
  );
  const resolver = new PresetEngineResolver(bindings, repo(E.FileEntity));
  const info = new InformationManagementService(
    runtime,
    access,
    resolver,
    audit,
  );
  assert.equal(
    (await info.overview(workspace.id, user.id)).permissions.plan,
    true,
  );
  checks.push(
    "the application database role can read migrated information-management tables",
  );

  const second = await repo(E.WorkspaceEntity).save({
    name: "Other accessible CDE",
    type: "project",
    createdBy: user.id,
  });
  const denied = await repo(E.WorkspaceEntity).save({
    name: "Inaccessible CDE",
    type: "project",
    createdBy: other.id,
  });
  await repo(E.WorkspaceMemberEntity).save({
    workspaceId: second.id,
    userId: user.id,
    role: "owner",
  });
  for (const [workspaceId, reviewer] of [
    [workspace.id, user.id],
    [second.id, user.id],
    [denied.id, user.id],
    [workspace.id, other.id],
  ]) {
    const instance = await repo(E.ApprovalWorkflowInstanceEntity).save({
      workspaceId,
      workflowKey: "test",
      definitionSnapshot: { key: "test", steps: [] },
      resourceType: "FILE",
      resourceId: randomUUID(),
      status: "IN_PROGRESS",
      startedBy: other.id,
    });
    await repo(E.ApprovalStepInstanceEntity).save({
      workflowInstanceId: instance.id,
      stepKey: "review",
      status: "IN_PROGRESS",
      approverUserId: reviewer,
    });
  }
  const approvals = new ApprovalExecutorService(
    repo(E.ApprovalWorkflowInstanceEntity),
    repo(E.ApprovalStepInstanceEntity),
    undefined,
    access,
    runtime,
    audit,
  );
  const scoped = await approvals.listInbox(user.id, workspace.id);
  assert.equal(scoped.length, 1);
  assert.equal(scoped[0].workflowInstance.workspaceId, workspace.id);
  assert.equal((await approvals.listInbox(user.id)).length, 2);
  assert.equal((await approvals.listInbox(user.id, denied.id)).length, 0);
  checks.push(
    "real SQL scopes approval inbox by workspace and excludes inaccessible or other-user assignments",
  );

  // Exercise translation migration against PostgreSQL without altering live data.
  const { Iso19650PresetLocalization2150000000000 } = load(
    "migrations/2150000000000-Iso19650PresetLocalization",
  );
  const { ISO_19650_CDE_LOCALIZATION } = load(
    "modules/platform/presets/seed/iso-19650-cde.localization",
  );
  const runner = owner.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  try {
    const migration = new Iso19650PresetLocalization2150000000000();
    const target = "key = 'iso_19650_cde' AND semver = '2.0.0' AND is_system = true";
    const hashes = () => runner.query(`SELECT
      (SELECT md5(coalesce(string_agg(row_to_json(b)::text, '|' ORDER BY id), '')) FROM workspace_preset_bindings b) AS bindings,
      (SELECT md5(coalesce(string_agg(row_to_json(m)::text, '|' ORDER BY id), '')) FROM metadata_schemas m) AS metadata,
      (SELECT md5(coalesce(string_agg((schema - 'i18n')::text, '|' ORDER BY id), '')) FROM preset_definitions) AS definitions`);
    const before = await hashes();
    await runner.query(`UPDATE preset_definitions SET schema = schema - 'i18n' WHERE ${target}`);
    const others = await runner.query(`SELECT id, schema FROM preset_definitions WHERE NOT (${target}) ORDER BY id`);
    await migration.up(runner);
    const [localized] = await runner.query(`SELECT schema->'i18n' AS i18n FROM preset_definitions WHERE ${target}`);
    assert.deepEqual(localized.i18n, ISO_19650_CDE_LOCALIZATION);
    assert.deepEqual(await hashes(), before);
    assert.deepEqual(await runner.query(`SELECT id, schema FROM preset_definitions WHERE NOT (${target}) ORDER BY id`), others);
    checks.push("translation migration leaves binding snapshots, overrides, metadata and other preset versions unchanged");
    await migration.up(runner);
    assert.deepEqual((await runner.query(`SELECT schema->'i18n' AS i18n FROM preset_definitions WHERE ${target}`))[0].i18n, localized.i18n);
    checks.push("translation migration can run again without changing its result");
    const custom = { source: "Project Code", translations: { "vi-VN": "Mã riêng" } };
    await runner.query(`UPDATE preset_definitions SET schema = jsonb_set(schema, '{i18n,entries,metadataSchema.project_code.label}', $1::jsonb) WHERE ${target}`, [JSON.stringify(custom)]);
    await migration.up(runner);
    assert.deepEqual((await runner.query(`SELECT schema->'i18n'->'entries'->'metadataSchema.project_code.label' AS label FROM preset_definitions WHERE ${target}`))[0].label, custom);
    await migration.down(runner);
    assert.deepEqual((await runner.query(`SELECT schema->'i18n'->'entries'->'metadataSchema.project_code.label' AS label FROM preset_definitions WHERE ${target}`))[0].label, custom);
    checks.push("migration and rollback preserve edited translations");
    await runner.query(`UPDATE preset_definitions SET schema = jsonb_set(schema, '{i18n}', $1::jsonb) WHERE ${target}`, [JSON.stringify(ISO_19650_CDE_LOCALIZATION)]);
    await migration.down(runner);
    assert.equal((await runner.query(`SELECT schema->'i18n' AS i18n FROM preset_definitions WHERE ${target}`))[0].i18n, null);
    assert.deepEqual(await hashes(), before);
    checks.push("rollback removes untouched translations while retaining operational configuration");
  } finally {
    await runner.rollbackTransaction();
    await runner.release();
  }
  checks.push(...await checkProjectDirectory({ owner, runtime, root, access, bindings, resolver, audit, user, other, workspace, second }));
  checks.push(...await checkCdePresentation(owner, root));
  checks.push(...await checkMultiPartyCde({ runtime, root, bindings, resolver, user, other }));
  console.log(JSON.stringify({ passed: checks.length, checks }));
} finally {
  if (runtime?.isInitialized) await runtime.destroy();
  if (owner?.isInitialized) await owner.destroy();
  if (started) docker("rm", "-f", container);
}
