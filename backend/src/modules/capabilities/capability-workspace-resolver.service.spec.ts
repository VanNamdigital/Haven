import { describe, expect, it } from '@jest/globals';
import type { Request } from 'express';
import type { Repository } from 'typeorm';
import { CapabilityWorkspaceResolver } from './capability-workspace-resolver.service';
import { CapabilityResourceWorkspaceRegistry } from './capability-resource-workspace.registry';

type ResourceRows = Record<string, string>;

function repository(rows: ResourceRows): Repository<never> {
  return {
    async findOne(options: { where: { id: string } }) {
      const workspaceId = rows[options.where.id];
      return workspaceId ? { id: options.where.id, workspaceId } : null;
    },
  } as unknown as Repository<never>;
}

function versionRepository(rows: ResourceRows): Repository<never> {
  return {
    async findOne(options: { where: { id: string } }) {
      const workspaceId = rows[options.where.id];
      return workspaceId ? { id: options.where.id, file: { workspaceId } } : null;
    },
  } as unknown as Repository<never>;
}

function request(input: {
  params?: Record<string, string>;
  body?: Record<string, unknown>;
  query?: Record<string, unknown>;
  url?: string;
}): Request {
  return {
    params: input.params ?? {},
    body: input.body ?? {},
    query: input.query ?? {},
    path: input.url ?? '',
    url: input.url ?? '',
    originalUrl: input.url ?? '',
  } as unknown as Request;
}

function createResolver(): CapabilityWorkspaceResolver {
  const registry = new CapabilityResourceWorkspaceRegistry();
  const businessResources: Record<string, string> = {
    'workflow-instance:workflow-1': 'workspace-workflow',
    'workflow-template:template-1': 'workspace-template',
    'task:task-1': 'workspace-task',
    'task-board:board-1': 'workspace-board',
    'issue:issue-1': 'workspace-issue',
    'issue-message:message-1': 'workspace-issue',
    'issue-attachment:attachment-1': 'workspace-issue',
    'transmittal:transmittal-1': 'workspace-transmittal',
    'review:review-1': 'workspace-transmittal',
    'comment:comment-1': 'workspace-transmittal',
  };
  registry.register({
    resourceKinds: [
      'workflow-instance',
      'workflow-template',
      'task',
      'task-board',
      'issue',
      'issue-message',
      'issue-attachment',
      'transmittal',
      'review',
      'comment',
    ],
    async resolveWorkspaceId(kind, id) {
      return businessResources[`${kind}:${id}`] ?? null;
    },
  });

  return new CapabilityWorkspaceResolver(
    repository({ 'file-1': 'workspace-file' }) as never,
    versionRepository({ 'version-1': 'workspace-version' }) as never,
    repository({ 'folder-1': 'workspace-folder' }) as never,
    registry,
    repository({ 'share-1': 'workspace-share' }) as never,
    repository({ 'link-1': 'workspace-link' }) as never,
  );
}

describe('CapabilityWorkspaceResolver', () => {
  it.each([
    ['workspace from path', request({ params: { workspaceId: 'workspace-path' } }), 'workspace-path'],
    ['workspace from body', request({ body: { workspaceId: 'workspace-body' } }), 'workspace-body'],
    ['workspace from query', request({ query: { workspaceId: 'workspace-query' } }), 'workspace-query'],
    ['file resource', request({ params: { fileId: 'file-1' } }), 'workspace-file'],
    ['file version resource', request({ body: { fileVersionId: 'version-1' } }), 'workspace-version'],
    ['folder resource', request({ query: { folderId: 'folder-1' } }), 'workspace-folder'],
    ['workflow instance resource', request({ params: { instanceId: 'workflow-1' } }), 'workspace-workflow'],
    ['workflow template resource', request({ params: { templateId: 'template-1' } }), 'workspace-template'],
    ['task resource', request({ params: { taskId: 'task-1' } }), 'workspace-task'],
    ['task board resource', request({ params: { boardId: 'board-1' } }), 'workspace-board'],
    ['issue resource', request({ params: { issueId: 'issue-1' } }), 'workspace-issue'],
    ['issue message resource', request({ params: { messageId: 'message-1' } }), 'workspace-issue'],
    ['issue attachment resource', request({ params: { attachmentId: 'attachment-1' } }), 'workspace-issue'],
    ['transmittal resource', request({ params: { transmittalId: 'transmittal-1' } }), 'workspace-transmittal'],
    ['review resource', request({ params: { id: 'review-1' }, url: '/reviews/review-1' }), 'workspace-transmittal'],
    ['comment resource', request({ params: { id: 'comment-1' }, url: '/comments/comment-1/reply' }), 'workspace-transmittal'],
  ])('resolves canonical %s', async (_label, input, workspaceId) => {
    await expect(createResolver().resolve(input)).resolves.toBe(workspaceId);
  });

  it('rejects a client workspace that disagrees with its referenced resource', async () => {
    await expect(
      createResolver().resolve(request({
        params: { fileId: 'file-1' },
        query: { workspaceId: 'workspace-attacker' },
      })),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'WORKSPACE_RESOURCE_MISMATCH' }),
    });
  });

  it('does not trust a workspace ID when the referenced resource does not exist', async () => {
    await expect(
      createResolver().resolve(request({
        params: { fileId: 'missing-file' },
        query: { workspaceId: 'workspace-attacker' },
      })),
    ).resolves.toBeNull();
  });
});
