import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { REQUIRED_PERMISSIONS_KEY, Permission } from '@common/decorators/permissions.decorator';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator';
import {
  EffectivePermissionTarget,
  WorkspaceAccessService,
} from '@modules/workspaces/workspace-access.service';
import { ShareResourceType } from '@entities/enums';
import { AuditService } from '@modules/audit/audit.service';
import { DataSource } from 'typeorm';
import { FileEntity, FileVersionEntity } from '@entities/index';

@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly logger = new Logger(PermissionsGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly workspaceAccessService: WorkspaceAccessService,
    private readonly auditService: AuditService,
    private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const requiredPermissions = this.reflector.getAllAndOverride<Permission[]>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const user = request.user as { id?: string; roles?: string[] } | undefined;

    if (!user?.id) {
      throw new UnauthorizedException({
        message: 'Authentication is required for this operation.',
        errorCode: 'AUTH_REQUIRED',
        suggestedAction: 'Authenticate and retry your request.',
      });
    }

    const workspaceId = await this.resolveWorkspaceId(request);

    if (!workspaceId) {
      // System-wide endpoints have no workspace membership to resolve. Keep
      // this bypass narrow: only a realm super admin may use ADMIN_MANAGE.
      if (this.canUseGlobalAdminPermission(requiredPermissions, user.roles)) {
        return true;
      }

      await this.logPermissionDenied(request, user.id, null, requiredPermissions, 'WORKSPACE_CONTEXT_REQUIRED');
      throw new ForbiddenException({
        message: 'Workspace context is required for permission checks.',
        errorCode: 'WORKSPACE_CONTEXT_REQUIRED',
        suggestedAction: 'Provide workspaceId in path, query, or body and retry.',
      });
    }

    const target = this.resolvePermissionTarget(request);
    const hasEffectivePermissions = await this.workspaceAccessService.hasEffectivePermissions(
      user.id,
      workspaceId,
      requiredPermissions,
      target,
    );

    if (!hasEffectivePermissions) {
      await this.logPermissionDenied(request, user.id, workspaceId, requiredPermissions, 'PERMISSION_DENIED', target);
      throw new ForbiddenException({
        message: 'You do not have permission for this operation.',
        errorCode: 'PERMISSION_DENIED',
        suggestedAction: 'Contact your workspace administrator for access.',
      });
    }

    return true;
  }

  private async logPermissionDenied(
    request: Request,
    userId: string,
    workspaceId: string | null,
    requiredPermissions: Permission[],
    reason: string,
    target?: EffectivePermissionTarget,
  ): Promise<void> {
    try {
      // Query strings can contain signed URL or route-token values. Audit the
      // endpoint shape, not credentials supplied with the request.
      const endpoint = (request.originalUrl ?? request.url ?? request.path).split('?')[0];
      await this.auditService.log({
        workspaceId,
        userId,
        action: 'permission.denied',
        resourceType: target?.type ?? 'http_request',
        resourceId: target?.id ?? `${request.method} ${endpoint}`,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
        details: {
          reason,
          requiredPermissions,
          method: request.method,
          path: endpoint,
          target,
        },
      });
    } catch (error) {
      this.logger.warn(`Failed to log permission denied: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  }

  private async resolveWorkspaceId(request: Request): Promise<string | undefined> {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const query = (request.query ?? {}) as Record<string, unknown>;
    const explicitWorkspaceId = this.firstString(
      request.params.workspaceId ??
      request.params.wid ??
      body.workspaceId ??
      query.workspaceId,
    );

    const ensureWorkspaceMatchesExplicitContext = (resolvedWorkspaceId: string | null): string | undefined => {
      if (resolvedWorkspaceId && explicitWorkspaceId && resolvedWorkspaceId !== explicitWorkspaceId) {
        throw new ForbiddenException({
          message: 'The supplied workspace does not match the referenced resource.',
          errorCode: 'WORKSPACE_RESOURCE_MISMATCH',
          suggestedAction: 'Use the workspace that owns the referenced resource.',
        });
      }

      return resolvedWorkspaceId ?? undefined;
    };

    const fileVersionId = this.firstString(
      request.params.fileVersionId ?? body.fileVersionId ?? query.fileVersionId,
    );
    if (fileVersionId) {
      const row = await this.dataSource
        .getRepository(FileVersionEntity)
        .createQueryBuilder('file_version')
        .innerJoin(FileEntity, 'file', 'file.id = file_version.file_id')
        .select('file.workspace_id', 'workspaceId')
        .where('file_version.id = :fileVersionId', { fileVersionId })
        .getRawOne<{ workspaceId: string }>();
      return ensureWorkspaceMatchesExplicitContext(row?.workspaceId ?? null);
    }

    const shareId = this.firstString(request.params.shareId ?? body.shareId ?? query.shareId);
    if (shareId) {
      return ensureWorkspaceMatchesExplicitContext(await this.workspaceAccessService.getWorkspaceIdForShare(shareId));
    }

    const linkId = this.firstString(request.params.linkId ?? body.linkId ?? query.linkId);
    if (linkId) {
      return ensureWorkspaceMatchesExplicitContext(await this.workspaceAccessService.getWorkspaceIdForPublicLink(linkId));
    }

    const instanceId = this.firstString(
      request.params.instanceId ?? body.instanceId ?? body.workflowInstanceId ?? query.instanceId ?? query.workflowInstanceId,
    );
    if (instanceId) {
      if ((request.originalUrl ?? request.url ?? request.path).includes('/approvals/')) return ensureWorkspaceMatchesExplicitContext(await this.workspaceAccessService.getWorkspaceIdForApprovalInstance(instanceId));
      return ensureWorkspaceMatchesExplicitContext(await this.workspaceAccessService.getWorkspaceIdForWorkflowInstance(instanceId));
    }

    const templateId = this.firstString(
      request.params.templateId ?? body.templateId ?? body.workflowTemplateId ?? query.templateId ?? query.workflowTemplateId,
    );
    if (templateId) {
      return ensureWorkspaceMatchesExplicitContext(await this.workspaceAccessService.getWorkspaceIdForWorkflowTemplate(templateId));
    }

    const taskId = this.firstString(request.params.taskId ?? body.taskId ?? query.taskId);
    if (taskId) {
      return ensureWorkspaceMatchesExplicitContext(await this.workspaceAccessService.getWorkspaceIdForTask(taskId));
    }

    const boardId = this.firstString(request.params.boardId ?? body.boardId ?? query.boardId);
    if (boardId) {
      return ensureWorkspaceMatchesExplicitContext(await this.workspaceAccessService.getWorkspaceIdForTaskBoard(boardId));
    }

    const fileId = this.firstString(request.params.fileId ?? body.fileId ?? query.fileId);
    if (fileId) {
      return ensureWorkspaceMatchesExplicitContext(await this.workspaceAccessService.getWorkspaceIdForFile(fileId));
    }

    const entityId = this.firstString(request.params.id);
    if (entityId) {
      const url = request.originalUrl ?? request.url ?? request.path;
      if (url.match(/\/transmittals\/[a-zA-Z0-9-]+/)) {
        return ensureWorkspaceMatchesExplicitContext(await this.workspaceAccessService.getWorkspaceIdForTransmittal(entityId));
      }
      if (url.match(/\/reviews\/[a-zA-Z0-9-]+/)) {
        return ensureWorkspaceMatchesExplicitContext(await this.workspaceAccessService.getWorkspaceIdForReview(entityId));
      }
      if (url.match(/\/comments\/[a-zA-Z0-9-]+/)) {
        return ensureWorkspaceMatchesExplicitContext(await this.workspaceAccessService.getWorkspaceIdForComment(entityId));
      }
    }

    return explicitWorkspaceId;
  }

  private resolvePermissionTarget(request: Request): EffectivePermissionTarget | undefined {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const fileId = this.firstString(request.params.fileId);
    if (fileId) {
      return { type: ShareResourceType.FILE, id: fileId };
    }

    const folderId = this.firstString(request.params.folderId);
    if (folderId) {
      return { type: ShareResourceType.FOLDER, id: folderId };
    }

    const queryParentId = this.firstString(request.query.parentId);
    if (queryParentId) {
      return { type: ShareResourceType.FOLDER, id: queryParentId };
    }

    const bodyFolderId = this.firstString(body.folderId);
    if (bodyFolderId) {
      return { type: ShareResourceType.FOLDER, id: bodyFolderId };
    }

    const bodyParentId = this.firstString(body.parentId);
    if (bodyParentId) {
      return { type: ShareResourceType.FOLDER, id: bodyParentId };
    }

    const bodyResourceType = body.resourceType;
    const bodyResourceId = this.firstString(body.resourceId);
    if (
      (bodyResourceType === ShareResourceType.FILE ||
        bodyResourceType === ShareResourceType.FOLDER) &&
      bodyResourceId
    ) {
      return { type: bodyResourceType, id: bodyResourceId };
    }

    return undefined;
  }

  private firstString(value: unknown): string | undefined {
    if (typeof value === 'string' && value) {
      return value;
    }

    if (Array.isArray(value)) {
      const first = value.find((item) => typeof item === 'string' && item);
      return typeof first === 'string' ? first : undefined;
    }

    return undefined;
  }

  private canUseGlobalAdminPermission(
    requiredPermissions: Permission[],
    roles: string[] | undefined,
  ): boolean {
    return (
      requiredPermissions.length > 0 &&
      requiredPermissions.every((permission) => permission === Permission.ADMIN_MANAGE) &&
      roles?.includes('super_admin') === true
    );
  }
}
