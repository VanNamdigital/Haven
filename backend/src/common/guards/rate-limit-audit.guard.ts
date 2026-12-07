import { ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  ThrottlerLimitDetail,
  ThrottlerModuleOptions,
  ThrottlerStorage,
} from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AuditService } from '@modules/audit/audit.service';

@Injectable()
export class RateLimitAuditGuard extends ThrottlerGuard {
  private readonly auditLogger = new Logger(RateLimitAuditGuard.name);

  constructor(
    @InjectThrottlerOptions()
    options: ThrottlerModuleOptions,
    @InjectThrottlerStorage()
    storageService: ThrottlerStorage,
    reflector: Reflector,
    private readonly auditService: AuditService,
  ) {
    super(options, storageService, reflector);
  }

  protected override async throwThrottlingException(
    context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    const response = context.switchToHttp().getResponse<Response>();
    const retryAfter = Math.ceil(throttlerLimitDetail.timeToBlockExpire / 1000);
    response.setHeader('Retry-After', String(retryAfter));
    response.setHeader('X-RateLimit-Limit', String(throttlerLimitDetail.limit));
    response.setHeader('X-RateLimit-Remaining', '0');
    response.setHeader('X-RateLimit-Reset', String(Math.ceil(Date.now() / 1000) + retryAfter));

    await this.auditRateLimitViolation(context, throttlerLimitDetail);
    await super.throwThrottlingException(context, throttlerLimitDetail);
  }

  private auditRateLimitViolation(
    context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): void {
    if (!this.auditService) {
      return;
    }

    const request = context.switchToHttp().getRequest<Request & { user?: { id?: string } }>();
    const path = request.originalUrl ?? request.url ?? 'unknown';

    this.auditService.log({
      workspaceId: null,
      userId: request.user?.id ?? null,
      action: 'security.rate_limit.violation',
      resourceType: 'http_request',
      resourceId: `${request.method ?? 'UNKNOWN'} ${path}`,
      ipAddress: request.ip ?? null,
      userAgent: request.headers?.['user-agent'] ?? null,
      details: {
        method: request.method,
        path,
        key: throttlerLimitDetail.key,
        tracker: throttlerLimitDetail.tracker,
        limit: throttlerLimitDetail.limit,
        ttl: throttlerLimitDetail.ttl,
        totalHits: throttlerLimitDetail.totalHits,
        timeToExpire: throttlerLimitDetail.timeToExpire,
        timeToBlockExpire: throttlerLimitDetail.timeToBlockExpire,
      },
    }).catch((error) => {
      this.auditLogger.warn(`Failed to audit rate limit violation: ${error instanceof Error ? error.message : 'unknown error'}`);
    });
  }
}
