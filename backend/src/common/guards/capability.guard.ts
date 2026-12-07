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
import { REQUIRED_CAPABILITIES_KEY } from '@common/decorators/capability.decorator';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator';
import type { CapabilityKey } from '@common/contracts/capability';
import { AuditService } from '@modules/audit/audit.service';
import { CapabilitiesService } from '@modules/capabilities/capabilities.service';
import { CapabilityWorkspaceResolver } from '@modules/capabilities/capability-workspace-resolver.service';
import { CapabilityRolloutService } from '@modules/capabilities/capability-rollout.service';
import {
  evaluateCapabilityAccess,
  requestCapabilityIntent,
} from '@modules/capabilities/capability-access';

@Injectable()
export class CapabilityGuard implements CanActivate {
  private readonly logger = new Logger(CapabilityGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly workspaceResolver: CapabilityWorkspaceResolver,
    private readonly capabilitiesService: CapabilitiesService,
    private readonly rolloutService: CapabilityRolloutService,
    private readonly auditService: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredCapabilities = this.reflector.getAllAndOverride<CapabilityKey[]>(
      REQUIRED_CAPABILITIES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredCapabilities?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const user = request.user as { id?: string } | undefined;
    if (!user?.id) {
      throw new UnauthorizedException({
        message: 'Authentication is required for capability-controlled operations.',
        errorCode: 'AUTH_REQUIRED',
        suggestedAction: 'Authenticate and retry the request.',
      });
    }

    const workspaceId = await this.workspaceResolver.resolve(request);
    if (!workspaceId) {
      await this.logDenied(request, user.id, null, requiredCapabilities, 'WORKSPACE_CONTEXT_REQUIRED');
      throw new ForbiddenException({
        message: 'Workspace context is required for capability checks.',
        errorCode: 'WORKSPACE_CONTEXT_REQUIRED',
        suggestedAction: 'Provide a workspace or a resource owned by one.',
      });
    }

    // Existing workspaces retain legacy authorization until explicitly added
    // to M7 rollout. Once enabled, Capability remains an AND check with
    // PermissionsGuard rather than a replacement for it.
    if (!this.rolloutService.isEnabledForWorkspace(workspaceId)) {
      return true;
    }

    const intent = requestCapabilityIntent(request.method);
    for (const key of requiredCapabilities) {
      const mode = await this.capabilitiesService.getEffectiveCapabilityMode(workspaceId, key);
      const decision = evaluateCapabilityAccess(mode, intent);
      if (!decision.allowed && decision.reason === 'CAPABILITY_DISABLED') {
        await this.logDenied(request, user.id, workspaceId, [key], decision.reason);
        throw new ForbiddenException({
          message: `The ${key} capability is disabled for this workspace.`,
          errorCode: decision.reason,
          suggestedAction: 'Contact a workspace administrator to enable the capability.',
        });
      }
      if (!decision.allowed && decision.reason === 'CAPABILITY_READ_ONLY') {
        await this.logDenied(request, user.id, workspaceId, [key], decision.reason);
        throw new ForbiddenException({
          message: `The ${key} capability is read-only for this workspace.`,
          errorCode: decision.reason,
          suggestedAction: 'Ask a workspace administrator to enable writing for the capability.',
        });
      }
    }

    return true;
  }

  private async logDenied(
    request: Request,
    userId: string,
    workspaceId: string | null,
    capabilityKeys: CapabilityKey[],
    reason: string,
  ): Promise<void> {
    try {
      // Query strings may contain signed URLs. Keep denial audit context to
      // the route path and record the decision inputs as separate fields.
      const endpoint = (request.originalUrl ?? request.url ?? request.path).split('?')[0];
      await this.auditService.log({
        workspaceId,
        userId,
        action: 'capability.denied',
        resourceType: 'http_request',
        resourceId: `${request.method} ${endpoint}`,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
        details: {
          reason,
          capabilityKey: capabilityKeys.length === 1 ? capabilityKeys[0] : null,
          capabilityKeys,
          workspaceId,
          actorId: userId,
          endpoint,
          method: request.method,
          path: endpoint,
        },
      });
    } catch (error) {
      this.logger.warn(`Failed to audit capability denial: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  }
}
