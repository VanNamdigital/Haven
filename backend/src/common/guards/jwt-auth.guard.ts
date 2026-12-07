import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { AuthService } from '@modules/auth/auth.service';
import { IS_PUBLIC_KEY } from '@common/decorators/public.decorator';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const authHeader = request.header('authorization');

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        message: 'Missing bearer token.',
        errorCode: 'MISSING_BEARER_TOKEN',
        suggestedAction: 'Authenticate through Keycloak and provide Authorization header.',
      });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const user = await this.authService.validateAccessToken(token, {
      ipAddress: request.ip ?? null,
      userAgent: request.header('user-agent') ?? null,
    });

    request.user = user;
    return true;
  }
}