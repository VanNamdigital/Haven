import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { IsNull, Not } from 'typeorm';
import type { DataSource } from 'typeorm';
import { AuditLogEntity, FileEntity, FolderEntity, WorkspaceEntity } from '@entities/index';
import { WorkspaceType } from '@entities/enums';
import { AuditService } from '@modules/audit/audit.service';

type Args = {
  apply: boolean;
  actorId: string | null;
  pattern: RegExp;
  limit: number;
};

const DEFAULT_TEST_PATTERN = '(^|[\\s_-])(test|qa|demo|smoke|playwright|e2e|tmp|temp)([\\s_-]|$)|^(test|qa|demo|smoke|playwright|e2e|tmp|temp)';
const PROTECTED_TYPES = new Set<WorkspaceType>([
  WorkspaceType.ORGANIZATION,
  WorkspaceType.DEPARTMENT,
  WorkspaceType.TEAM,
]);
const PROTECTED_NAMES = new Set(['default', 'root', 'production', 'prod', 'company', 'organization']);
const IMPORTANT_DATA_RELATIONS = [
  { table: 'issues', column: 'workspace_id' },
  { table: 'jobs', column: 'workspace_id' },
  { table: 'task_boards', column: 'workspace_id' },
  { table: 'tasks', column: 'workspace_id' },
  { table: 'workflow_instances', column: 'workspace_id' },
  { table: 'workflow_templates', column: 'workspace_id' },
] as const;
const RELATED_METADATA_RELATIONS = [
  { table: 'public_links', column: 'workspace_id' },
  { table: 'shares', column: 'workspace_id' },
  { table: 'special_access_requests', column: 'target_workspace_id' },
  { table: 'storage_reservations', column: 'workspace_id' },
  { table: 'tags', column: 'workspace_id' },
  { table: 'workspace_custom_roles', column: 'workspace_id' },
] as const;

function loadEnvFile(filePath: string): void {
  if (!existsSync(filePath)) {
    return;
  }
  for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }
    const key = trimmed.slice(0, separatorIndex).trim();
    let value = trimmed.slice(separatorIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] ??= value;
  }
}

function loadLocalEnvDefaults(): void {
  [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), '..', '.env'),
    resolve(process.cwd(), 'infrastructure', '.env.dev'),
    resolve(process.cwd(), '..', 'infrastructure', '.env.dev'),
    resolve(__dirname, '..', '..', '..', '.env'),
    resolve(__dirname, '..', '..', '..', 'infrastructure', '.env.dev'),
  ].forEach(loadEnvFile);
}

function getArgValue(name: string): string | null {
  const prefix = `${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

function parseArgs(): Args {
  const pattern = getArgValue('--name-pattern') ?? DEFAULT_TEST_PATTERN;
  const limit = Number.parseInt(getArgValue('--limit') ?? '100', 10);
  return {
    apply: process.argv.includes('--apply'),
    actorId: getArgValue('--actor-id'),
    pattern: new RegExp(pattern, 'i'),
    limit: Number.isFinite(limit) && limit > 0 ? Math.min(limit, 500) : 100,
  };
}

async function countRelations(
  dataSource: DataSource,
  workspaceId: string,
  relations: ReadonlyArray<{ table: string; column: string }>,
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const relation of relations) {
    const rows = (await dataSource.query(
      `SELECT COUNT(*)::int AS count FROM ${relation.table} WHERE ${relation.column} = $1`,
      [workspaceId],
    )) as Array<{ count: number }>;
    counts[relation.table] = Number(rows[0]?.count ?? 0);
  }
  return counts;
}

async function main(): Promise<void> {
  const args = parseArgs();
  loadLocalEnvDefaults();
  const { default: dataSource } = await import('../data-source');
  await dataSource.initialize();
  try {
    const workspaceRepository = dataSource.getRepository(WorkspaceEntity);
    const fileRepository = dataSource.getRepository(FileEntity);
    const folderRepository = dataSource.getRepository(FolderEntity);
    const auditService = new AuditService(dataSource.getRepository(AuditLogEntity), dataSource as never);

    const workspaces = await workspaceRepository.find({
      order: { createdAt: 'DESC' },
      take: 1000,
    });
    const candidates: Array<{
      workspace: WorkspaceEntity;
      fileCount: number;
      nonRootFolderCount: number;
      memberCount: number;
      importantDataCounts: Record<string, number>;
      metadataRelationCounts: Record<string, number>;
      reason: string;
    }> = [];

    for (const workspace of workspaces) {
      const normalizedName = workspace.name.trim().toLowerCase();
      const taggedAsTest = (workspace.workspaceTags ?? []).some((tag) => args.pattern.test(tag));
      const namedAsTest = args.pattern.test(workspace.name);
      if (!namedAsTest && !taggedAsTest) {
        continue;
      }
      if (PROTECTED_TYPES.has(workspace.type) || PROTECTED_NAMES.has(normalizedName)) {
        continue;
      }
      if (Number(workspace.storageUsedBytes) > 0) {
        continue;
      }

      const [fileCount, nonRootFolderCount, memberCount, importantDataCounts, metadataRelationCounts] = await Promise.all([
        fileRepository.count({ where: { workspaceId: workspace.id } }),
        folderRepository.count({ where: { workspaceId: workspace.id, parentId: Not(IsNull()) } }),
        dataSource.query('SELECT COUNT(*)::int AS count FROM workspace_members WHERE workspace_id = $1', [workspace.id]),
        countRelations(dataSource, workspace.id, IMPORTANT_DATA_RELATIONS),
        countRelations(dataSource, workspace.id, RELATED_METADATA_RELATIONS),
      ]);

      if (fileCount > 0 || Object.values(importantDataCounts).some((count) => count > 0)) {
        continue;
      }

      candidates.push({
        workspace,
        fileCount,
        nonRootFolderCount,
        memberCount: Number(memberCount?.[0]?.count ?? 0),
        importantDataCounts,
        metadataRelationCounts,
        reason: namedAsTest ? 'name matches test pattern' : 'tag matches test pattern',
      });
      if (candidates.length >= args.limit) {
        break;
      }
    }

    console.table(candidates.map(({ workspace, memberCount, nonRootFolderCount, metadataRelationCounts, reason }) => ({
      id: workspace.id,
      name: workspace.name,
      type: workspace.type,
      members: memberCount,
      emptyFolders: nonRootFolderCount,
      metadataRows: Object.values(metadataRelationCounts).reduce((sum, count) => sum + count, 0),
      storageUsedBytes: workspace.storageUsedBytes,
      reason,
    })));

    if (!args.apply) {
      console.log(`Dry run only. Add --apply to delete ${candidates.length} empty test workspace(s).`);
      return;
    }

    for (const candidate of candidates) {
      await auditService.log({
        workspaceId: candidate.workspace.id,
        userId: args.actorId,
        action: 'workspace.test_cleanup.delete',
        resourceType: 'workspace',
        resourceId: candidate.workspace.id,
        details: {
          name: candidate.workspace.name,
          type: candidate.workspace.type,
          criteria: candidate.reason,
          fileCount: candidate.fileCount,
          emptyFolderCount: candidate.nonRootFolderCount,
          importantDataCounts: candidate.importantDataCounts,
          metadataRelationCounts: candidate.metadataRelationCounts,
          memberCount: candidate.memberCount,
          storageUsedBytes: candidate.workspace.storageUsedBytes,
        },
      });
      await workspaceRepository.delete({ id: candidate.workspace.id });
    }

    console.log(`Deleted ${candidates.length} empty test workspace(s).`);
  } finally {
    await dataSource.destroy();
  }
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
