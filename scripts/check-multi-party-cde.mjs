import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export async function checkMultiPartyCde({ runtime, root, bindings, resolver, user, other }) {
  const require = createRequire(import.meta.url);
  const load = file => require(path.join(root, 'backend/dist', file));
  const E = load('entities');
  const { PresetFilePolicy } = load('modules/platform/information-management/file-policy.module');
  const { eligiblePartyReviewers, assertPartyReviewer } = load('modules/platform/workflow-runtime/approval-participants');
  const { ISO_19650_MULTI_PARTY_PRESET } = load('modules/platform/presets/seed/multi-party-cde.seed');
  const { FileQueryService } = load('modules/files/services/file-query.service');
  const { SearchService } = load('modules/platform/search/search.service');
  const { SearchService: LegacySearchService } = load('modules/search/search.service');
  const repo = entity => runtime.getRepository(entity);
  const project = await repo(E.WorkspaceEntity).save({ name: 'Multi-party isolated acceptance', type: 'project', createdBy: user.id });
  const reviewer = await repo(E.UserEntity).save({ email: `${randomUUID()}@example.test`, name: 'Task team reviewer', keycloakId: randomUUID() });
  await repo(E.WorkspaceMemberEntity).save([
    { workspaceId: project.id, userId: user.id, role: 'owner' },
    { workspaceId: project.id, userId: other.id, role: 'manager' },
    { workspaceId: project.id, userId: reviewer.id, role: 'manager' },
  ]);
  const preset = await repo(E.PresetDefinitionEntity).findOneByOrFail({ key: ISO_19650_MULTI_PARTY_PRESET.key, semver: '2.1.0' });
  const old = await repo(E.PresetDefinitionEntity).findOneByOrFail({ key: preset.key, semver: '2.0.0' });
  const oldBinding = await bindings.bind({ workspaceId: project.id, presetId: old.id, boundBy: user.id });
  const oldSnapshot = structuredClone(oldBinding.schemaSnapshot);
  await bindings.bind({ workspaceId: project.id, presetId: preset.id, boundBy: user.id });
  assert.deepEqual((await repo(E.WorkspacePresetBindingEntity).findOneByOrFail({ id: oldBinding.id })).schemaSnapshot, oldSnapshot);
  const lead = await repo(E.ProjectOrganizationEntity).save({ workspaceId: project.id, code: 'LEAD', name: 'Lead consultant', projectRole: 'Consultant', informationRole: 'LEAD_APPOINTED_PARTY' });
  const client = await repo(E.ProjectOrganizationEntity).save({ workspaceId: project.id, code: 'CLIENT', name: 'Client', projectRole: 'Client', informationRole: 'APPOINTING_PARTY' });
  const task = await repo(E.ProjectTeamEntity).save({ workspaceId: project.id, organizationId: lead.id, code: 'ARC', name: 'Architecture', discipline: 'Architecture' });
  const clientTeam = await repo(E.ProjectTeamEntity).save({ workspaceId: project.id, organizationId: client.id, code: 'CLIENT', name: 'Client team', discipline: 'Client' });
  await repo(E.ProjectTeamMemberEntity).save([
    { workspaceId: project.id, teamId: task.id, userId: reviewer.id },
    { workspaceId: project.id, teamId: clientTeam.id, userId: other.id },
  ]);
  const schema = preset.schema, snapshot = { metadata: { task_team: 'ARC' } };
  const [share] = schema.approvalWorkflows[0].steps;
  const [authorize, accept] = schema.approvalWorkflows[1].steps;
  assert.deepEqual(await eligiblePartyReviewers(runtime.manager, project.id, share, snapshot), new Set([reviewer.id]));
  assert.deepEqual(await eligiblePartyReviewers(runtime.manager, project.id, authorize, snapshot), new Set([reviewer.id]));
  assert.deepEqual(await eligiblePartyReviewers(runtime.manager, project.id, accept, snapshot), new Set([other.id]));
  await assert.rejects(() => assertPartyReviewer(runtime.manager, project.id, accept, snapshot, reviewer.id));
  assert.equal((await eligiblePartyReviewers(runtime.manager, randomUUID(), accept, snapshot)).size, 0);
  const folder = await repo(E.FolderEntity).save({ workspaceId: project.id, name: 'WIP', path: '/WIP', createdBy: user.id, updatedBy: user.id });
  const file = await repo(E.FileEntity).save({ workspaceId: project.id, folderId: folder.id, name: 'DEMO-ARC-ZZ-00-DR-A-0001.pdf', extension: 'pdf', mimeType: 'application/pdf', sizeBytes: '10', createdBy: user.id, updatedBy: user.id, stateKey: 'wip' });
  const field = await repo(E.MetadataSchemaEntity).findOneByOrFail({ workspaceId: project.id, fieldKey: 'task_team' });
  await repo(E.FileMetadataValueEntity).save({ fileId: file.id, schemaFieldId: field.id, valueText: 'ARC', updatedBy: user.id });
  const policy = new PresetFilePolicy(resolver, runtime);
  assert.equal(await policy.canAccess(file.id, project.id, user.id), true);
  assert.equal(await policy.canAccess(file.id, project.id, reviewer.id), true);
  assert.equal(await policy.canAccess(file.id, project.id, other.id), false);
  assert.equal(await policy.canAccess(file.id, project.id), false);
  const query = new FileQueryService(repo(E.WorkspaceEntity), repo(E.FolderEntity), repo(E.FileEntity), repo(E.FileVersionEntity), repo(E.FileMetadataEntity), policy);
  assert.equal((await query.listByFolder(project.id, folder.id, { actorId: other.id })).total, 0);
  assert.equal((await query.listByFolder(project.id, folder.id, { actorId: reviewer.id })).total, 1);
  const version = await repo(E.FileVersionEntity).save({ fileId: file.id, versionNumber: 1, storageKey: 'test/wip-visibility', sizeBytes: '10', mimeType: file.mimeType, createdBy: user.id });
  await repo(E.FileEntity).update(file.id, { currentVersionId: version.id, antivirusScanStatus: 'clean' });
  await runtime.query(`INSERT INTO search_documents(file_id,workspace_id,file_name,extension,tags,extracted_text,metadata_json) VALUES($1,$2,$3,'pdf','{}','', $4::jsonb)`, [file.id, project.id, file.name, JSON.stringify({ discipline: 'ARC' })]);
  const search = new SearchService(runtime, policy);
  const legacySearch = new LegacySearchService(repo(E.FileEntity), policy);
  assert.deepEqual(await search.search({ q: '', workspaceId: project.id }, other.id), { total: 0, hits: [], facets: {} });
  assert.equal((await search.search({ q: '', workspaceId: project.id }, reviewer.id)).total, 1);
  assert.equal((await legacySearch.search({ q: '', workspaceId: project.id }, other.id)).total, 0);
  assert.equal((await legacySearch.suggest(project.id, 'DEMO', other.id)).length, 0);
  assert.equal((await legacySearch.suggest(project.id, 'DEMO', reviewer.id)).length, 1);
  await repo(E.ProjectOrganizationEntity).update(lead.id, { isActive: false });
  assert.equal(await policy.canAccess(file.id, project.id, reviewer.id), false);
  await assert.rejects(() => assertPartyReviewer(runtime.manager, project.id, authorize, snapshot, reviewer.id));
  await repo(E.FileEntity).update(file.id, { stateKey: 'shared' });
  assert.equal(await policy.canAccess(file.id, project.id, other.id), true);
  return ['CDE 2.1 preserves old bindings, routes reviewers to the correct active party/team, rejects cross-project and inactive reviewers, and hides WIP from other parties, anonymous access, folder counts, search hits, facets and suggestions'];
}
