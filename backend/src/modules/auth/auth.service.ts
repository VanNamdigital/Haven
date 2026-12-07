import { Inject, Injectable, UnauthorizedException, forwardRef } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';
import { AuthenticatedUser } from '@common/decorators/current-user.decorator';
import { UsersService } from '@modules/users/users.service';
import { SessionsService } from '@modules/users/sessions.service';
import { NotificationsService } from '@modules/notifications/notifications.service';
import { isAcceptedTokenAudience } from './auth-token-audience';

type VerificationContext = {
  ipAddress: string | null;
  userAgent: string | null;
};

@Injectable()
export class AuthService {
  private jwks;

  constructor(
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly sessionsService: SessionsService,
    @Inject(forwardRef(() => NotificationsService))
    private readonly notificationsService: NotificationsService,
  ) {
    const jwksUri = this.configService.getOrThrow<string>('app.keycloakJwksUri');
    this.jwks = createRemoteJWKSet(new URL(jwksUri));
  }

  buildLoginUrl(redirectUri: string): string {
    const keycloakBaseUrl = this.configService.getOrThrow<string>('app.keycloakBaseUrl');
    const realm = this.configService.getOrThrow<string>('app.keycloakRealm');
    const clientId = this.configService.getOrThrow<string>('app.keycloakClientId');

    const url = new URL(`${keycloakBaseUrl}/realms/${realm}/protocol/openid-connect/auth`);
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid profile email');
    url.searchParams.set('redirect_uri', redirectUri);
    return url.toString();
  }

  async validateAccessToken(token: string, context?: VerificationContext, existingSessionOnly = false): Promise<AuthenticatedUser> {
    const issuer = this.configService.getOrThrow<string>('app.keycloakIssuer');
    const audience = this.configService.getOrThrow<string>('app.keycloakAudience');

    let payload: JWTPayload;

    try {
      const verification = await jwtVerify(token, this.jwks, {
        issuer,
      });
      payload = verification.payload;
    } catch (err) {
      if (!(err instanceof Error) || !err.message?.includes('JWT')) {
        this.jwks = createRemoteJWKSet(new URL(this.configService.getOrThrow<string>('app.keycloakJwksUri')));
      }
      throw new UnauthorizedException({
        message: 'Token verification failed.',
        errorCode: 'TOKEN_INVALID',
        suggestedAction: 'Authenticate again and retry your request.',
      });
    }

    if (!isAcceptedTokenAudience(payload, audience)) {
      throw new UnauthorizedException({
        message: 'Token audience is not accepted by this API.',
        errorCode: 'TOKEN_AUDIENCE_INVALID',
        suggestedAction: 'Authenticate with a client allowed to call the API.',
      });
    }

    const subject = typeof payload.sub === 'string' ? payload.sub : undefined;
    const email = typeof payload.email === 'string' ? payload.email : undefined;

    if (!subject || !email) {
      throw new UnauthorizedException({
        message: 'Token does not contain required identity claims.',
        errorCode: 'TOKEN_CLAIMS_INVALID',
        suggestedAction: 'Verify your Keycloak client scope and retry.',
      });
    }

    if (existingSessionOnly) await this.assertIdentitySessionActive(token, subject, payload.sid);

    const nameCandidate =
      (typeof payload.name === 'string' ? payload.name : undefined) ??
      (typeof payload.preferred_username === 'string' ? payload.preferred_username : undefined) ??
      email;

    const dbUser = existingSessionOnly ? await this.usersService.findByKeycloakId(subject) : await this.usersService.upsertUser({
      keycloakId: subject,
      email,
      name: nameCandidate,
    });
    if (!dbUser) throw new UnauthorizedException('User is no longer available.');
    this.usersService.assertActiveForLogin(dbUser);

    const realmRoles = Array.isArray((payload.realm_access as { roles?: unknown[] } | undefined)?.roles)
      ? ((payload.realm_access as { roles: string[] }).roles ?? [])
      : [];

    const sessionParams = {
      userId: dbUser.id,
      tokenIat: payload.iat ?? 0,
      tokenExp: payload.exp ?? 0,
      keycloakSessionId: typeof payload.sid === 'string' ? payload.sid : null,
      ipAddress: context?.ipAddress ?? null,
      userAgent: context?.userAgent ?? null,
    };
    if (existingSessionOnly) await this.sessionsService.assertExistingSession(sessionParams);
    const sessionTouch = existingSessionOnly ? null : await this.sessionsService.createOrTouch(sessionParams);
    if (sessionTouch?.isNewSession) {
      await this.notificationsService.create({
        userId: dbUser.id,
        type: 'security.new_login',
        title: 'New sign-in',
        message: `New sign-in detected from ${context?.ipAddress ?? 'unknown IP'}.`,
        data: {
          sessionId: sessionTouch.session.id,
          keycloakSessionId: sessionTouch.session.keycloakSessionId,
          ipAddress: context?.ipAddress ?? null,
          userAgent: context?.userAgent ?? null,
        },
      });
    }

    return {
      id: dbUser.id,
      keycloakId: subject,
      email,
      name: nameCandidate,
      roles: realmRoles,
      status: dbUser.status,
      preferences: dbUser.preferences ?? {},
      tokenIssuedAt: payload.iat ?? 0,
      tokenExpiresAt: payload.exp ?? 0,
    };
  }

  private async assertIdentitySessionActive(token: string, subject: string, sid: unknown): Promise<void> {
    const clientId = this.configService.get<string>('KEYCLOAK_INTROSPECTION_CLIENT_ID');
    const secret = this.configService.get<string>('KEYCLOAK_INTROSPECTION_CLIENT_SECRET');
    if (!clientId || !secret) {
      if (this.configService.get<string>('app.nodeEnv') === 'production') throw new UnauthorizedException('Realtime identity introspection is not configured.');
      return;
    }
    const issuer = this.configService.getOrThrow<string>('app.keycloakIssuer');
    const endpoint = new URL(`${issuer.replace(/\/$/, '')}/protocol/openid-connect/token/introspect`);
    if (endpoint.username || endpoint.password || (this.configService.get<string>('app.nodeEnv') === 'production' && endpoint.protocol !== 'https:')) throw new UnauthorizedException('Invalid identity introspection endpoint.');
    const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token, client_id: clientId, client_secret: secret }), redirect: 'error', signal: AbortSignal.timeout(5000) });
    const chunks: Uint8Array[] = []; let bytes = 0;
    for await (const chunk of response.body ?? []) { bytes += chunk.length; if (bytes > 64 * 1024) throw new UnauthorizedException('Invalid identity response.'); chunks.push(chunk); }
    const result = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { active?: boolean; sub?: string; sid?: string };
    if (!response.ok || result.active !== true || result.sub !== subject || (typeof sid === 'string' && result.sid !== sid)) throw new UnauthorizedException('Identity session has been revoked.');
  }

}
