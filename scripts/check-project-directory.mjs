import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { randomUUID } from "node:crypto";

export async function checkProjectDirectory({
  owner,
  runtime,
  root,
  access,
  bindings,
  resolver,
  audit,
  user,
  other,
  workspace,
  second,
}) {
  const require = createRequire(import.meta.url);
  const load = (file) => require(path.join(root, "backend/dist", file));
  const E = load("entities");
  const { ProjectDirectoryService } = load(
    "modules/platform/information-management/project-directory.service",
  );
  const { InformationManagementService } = load(
    "modules/platform/information-management/information-management.service",
  );
  const { assertProjectTeam } = load(
    "modules/platform/information-management/project-team-policy",
  );
  const { Permission } = load("common/decorators/permissions.decorator");
  const { validatePresetSchema } = load(
    "modules/platform/presets/preset-types",
  );
  const { VN_CONSTRUCTION_CDE_PRESET } = load(
    "modules/platform/presets/seed/vn-construction-cde.seed",
  );
  const snapshot = load(
    "migrations/data/vn-construction-cde-v2.0.snapshot",
  ).VN_CONSTRUCTION_CDE_PRESET;
  const { VnConstructionCde2170000000000 } = load(
    "migrations/2170000000000-VnConstructionCde",
  );
  const checks = [];
  assert.deepEqual(VN_CONSTRUCTION_CDE_PRESET, snapshot);
  assert.equal(validatePresetSchema(snapshot.schema).ok, true);
  assert.equal(
    snapshot.schema.approvalWorkflows.every(
      (workflow) =>
        !workflow.eSignHook &&
        workflow.preventSelfApproval &&
        workflow.requireResourceSnapshot,
    ),
    true,
  );
  const old = await runtime
    .getRepository(E.PresetDefinitionEntity)
    .findOneByOrFail({ key: snapshot.key, semver: "1.0.0" });
  await owner.query(
    "UPDATE preset_definitions SET status='PUBLISHED' WHERE id=$1",
    [old.id],
  );
  const legacy = await bindings.bind({
    workspaceId: second.id,
    presetId: old.id,
    boundBy: user.id,
  });
  const before = structuredClone(legacy.schemaSnapshot);
  const runner = owner.createQueryRunner();
  try {
    await runner.connect();
    await new VnConstructionCde2170000000000().up(runner);
  } finally {
    await runner.release();
  }
  assert.deepEqual(
    (await bindings.getActiveBinding(second.id)).schemaSnapshot,
    before,
  );
  assert.equal(
    (
      await runtime
        .getRepository(E.PresetDefinitionEntity)
        .findOneByOrFail({ id: old.id })
    ).status,
    "ARCHIVED",
  );
  checks.push(
    "VN 2.0 snapshot validates, uses real internal approvals and preserves existing VN 1.0 project snapshots",
  );

  const preset = await runtime
    .getRepository(E.PresetDefinitionEntity)
    .findOneByOrFail({ key: snapshot.key, semver: "2.0.0" });
  for (const id of [workspace.id, second.id])
    await bindings.bind({
      workspaceId: id,
      presetId: preset.id,
      boundBy: user.id,
    });
  resolver.invalidateAll();
  const directory = new ProjectDirectoryService(
    runtime,
    access,
    resolver,
    audit,
  );
  await assert.rejects(
    () => directory.overview(workspace.id, other.id),
    (error) => error.getStatus() === 403,
  );
  const organization = await directory.createOrganization(
    workspace.id,
    user.id,
    { code: "tvtk", name: "Design consultant", projectRole: "Designer" },
  );
  assert.equal(organization.code, "TVTK");
  await assert.rejects(
    () =>
      directory.createOrganization(workspace.id, user.id, {
        code: "TVTK",
        name: "Duplicate",
        projectRole: "Designer",
      }),
    (error) => error.getStatus() === 409,
  );
  const team = await directory.createTeam(workspace.id, user.id, {
    organizationId: organization.id,
    code: "ARC",
    name: "Architecture",
    discipline: "Architecture",
  });
  await assert.rejects(() =>
    directory.createTeam(second.id, user.id, {
      organizationId: organization.id,
      code: "ARC",
      name: "Foreign organization",
      discipline: "Architecture",
    }),
  );
  await assert.rejects(() =>
    directory.setMembers(workspace.id, user.id, team.id, [other.id]),
  );
  const membership = await runtime
    .getRepository(E.WorkspaceMemberEntity)
    .save({ workspaceId: workspace.id, userId: other.id, role: "viewer" });
  await directory.setMembers(workspace.id, user.id, team.id, [
    user.id,
    other.id,
  ]);
  assert.equal(
    (await directory.overview(workspace.id, other.id)).canManage,
    false,
  );
  await assert.rejects(
    () =>
      directory.createOrganization(workspace.id, other.id, {
        code: "NO",
        name: "Unauthorized",
        projectRole: "Other",
      }),
    (error) => error.getStatus() === 403,
  );
  assert.equal(
    await access.hasEffectivePermissions(other.id, workspace.id, [
      Permission.EDIT,
    ]),
    false,
  );
  assert.equal(
    (await directory.overview(workspace.id, user.id)).teams[0].members.length,
    2,
  );
  checks.push(
    "directory is workspace-scoped, requires membership, rejects duplicate codes and never elevates viewer permissions",
  );

  const info = new InformationManagementService(
    runtime,
    access,
    resolver,
    audit,
  );
  const plan = {
    code: "ARC-001",
    title: "Architectural drawings",
    taskTeam: "UNKNOWN",
    contractPackage: "PKG-01",
    responsibleUserId: user.id,
    milestone: "Design",
    plannedAt: "2027-01-01T00:00:00Z",
    dependencyIds: [],
  };
  await assert.rejects(
    () => info.plan(workspace.id, user.id, plan),
    (error) => error.getResponse().errorCode === "PROJECT_TEAM_REQUIRED",
  );
  await directory.setMembers(workspace.id, user.id, team.id, [other.id]);
  await assert.rejects(
    () => info.plan(workspace.id, user.id, { ...plan, taskTeam: "ARC" }),
    (error) =>
      error.getResponse().errorCode === "PROJECT_TEAM_RESPONSIBILITY_INVALID",
  );
  await directory.setMembers(workspace.id, user.id, team.id, [
    user.id,
    other.id,
  ]);
  const deliverable = await info.plan(workspace.id, user.id, {
    ...plan,
    taskTeam: "ARC",
  });
  assert.equal(deliverable.taskTeam, "ARC");
  await directory.updateOrganization(workspace.id, user.id, organization.id, {
    isActive: false,
  });
  await assert.rejects(
    () => assertProjectTeam(runtime.manager, workspace.id, "ARC"),
    (error) => error.getResponse().errorCode === "PROJECT_TEAM_REQUIRED",
  );
  assert.equal(
    (
      await runtime
        .getRepository(E.InformationDeliverableEntity)
        .findOneByOrFail({ id: deliverable.id })
    ).taskTeam,
    "ARC",
  );
  await directory.updateOrganization(workspace.id, user.id, organization.id, {
    isActive: true,
  });
  checks.push(
    "VN delivery planning requires a registered active team and an assigned responsible member; archives preserve previous plans",
  );

  await owner.query(
    `CREATE FUNCTION reject_project_directory_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action LIKE 'project.%' THEN RAISE EXCEPTION 'directory audit unavailable'; END IF; RETURN NEW; END $$`,
  );
  await owner.query(
    "CREATE TRIGGER reject_project_directory_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION reject_project_directory_audit()",
  );
  await assert.rejects(
    () => directory.setMembers(workspace.id, user.id, team.id, []),
    /directory audit unavailable/,
  );
  assert.equal(
    (await directory.overview(workspace.id, user.id)).teams[0].members.length,
    2,
  );
  await owner.query(
    "DROP TRIGGER reject_project_directory_audit ON audit_logs",
  );
  await owner.query("DROP FUNCTION reject_project_directory_audit()");
  await runtime.getRepository(E.WorkspaceMemberEntity).delete(membership.id);
  assert.equal(
    await runtime
      .getRepository(E.ProjectTeamMemberEntity)
      .countBy({ teamId: team.id, userId: other.id }),
    0,
  );
  await assert.rejects(
    () =>
      owner.query(
        "INSERT INTO project_team_members(workspace_id,team_id,user_id) VALUES($1,$2,$3)",
        [second.id, team.id, other.id],
      ),
    (error) => error.code === "23503",
  );
  assert.equal((await audit.verifyChain()).valid, true);
  checks.push(
    "audit failure rolls back roster changes; workspace-member removal cascades and SQL prevents cross-project team links",
  );
  return checks;
}
