import { Controller, Get, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Public } from '@common/decorators/public.decorator';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Get('login-url')
  getLoginUrl(@Req() req: { headers: Record<string, string | string[] | undefined> }): { url: string } {
    const forwardedProto = req.headers['x-forwarded-proto'];
    const host = req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost:3000';
    const protocol = typeof forwardedProto === 'string' ? forwardedProto : 'http';
    const redirectUri = `${protocol}://${host}/auth/callback`;

    return {
      url: this.authService.buildLoginUrl(redirectUri),
    };
  }

  @Get('me')
  getAuthenticatedUser(@CurrentUser() user: unknown): unknown {
    return user;
  }

  @Public()
  @Get('oidc-configuration')
  getOidcConfig(): { issuer: string; clientId: string; realm: string } {
    return {
      issuer: this.configService.getOrThrow<string>('app.keycloakIssuer'),
      clientId: this.configService.getOrThrow<string>('app.keycloakClientId'),
      realm: this.configService.getOrThrow<string>('app.keycloakRealm'),
    };
  }
}