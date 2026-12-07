import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, mergeMap } from 'rxjs';
import { CapabilitiesService, type EffectiveCapability } from './capabilities.service';

type HttpRequest = {
  method?: string;
  path?: string;
  originalUrl?: string;
  params?: Record<string, string | undefined>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Returns true only for the existing single-workspace representation. List,
 * settings, and nested workspace routes keep their public shapes unchanged.
 */
export function isWorkspaceDetailsRequest(request: HttpRequest): boolean {
  if (request.method?.toUpperCase() !== 'GET' || !request.params?.workspaceId) {
    return false;
  }

  const path = (request.path ?? request.originalUrl ?? '').split('?')[0];
  return /^\/workspaces\/[^/]+$/.test(path);
}

export function attachWorkspaceCapabilities(
  payload: unknown,
  capabilities: EffectiveCapability[],
): unknown {
  return isRecord(payload) ? { ...payload, capabilities } : payload;
}

/**
 * Capability Control owns this additive projection so Drive Core remains
 * independent of Business/Capability services. Existing workspace response
 * fields are preserved verbatim; only `capabilities` is appended.
 */
@Injectable()
export class WorkspaceCapabilityResponseInterceptor implements NestInterceptor {
  constructor(private readonly capabilitiesService: CapabilitiesService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<HttpRequest>();
    if (!isWorkspaceDetailsRequest(request)) {
      return next.handle();
    }

    const workspaceId = request.params?.workspaceId;
    if (!workspaceId) {
      return next.handle();
    }

    return next.handle().pipe(
      mergeMap(async (payload) =>
        attachWorkspaceCapabilities(
          payload,
          await this.capabilitiesService.getEffectiveCapabilities(workspaceId),
        ),
      ),
    );
  }
}
