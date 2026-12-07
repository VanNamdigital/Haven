import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

export interface AuthenticatedUser {
  id: string;
  keycloakId: string;
  email: string;
  name: string;
  roles: string[];
  status?: string;
  preferences?: Record<string, unknown>;
  tokenIssuedAt: number;
  tokenExpiresAt: number;
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  const request = ctx.switchToHttp().getRequest<Request>();
  return request.user as AuthenticatedUser;
});
