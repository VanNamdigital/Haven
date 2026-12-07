import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type KeycloakSession = {
  id: string;
  username?: string;
  userId?: string;
  ipAddress?: string;
  start?: number;
  lastAccess?: number;
  clients?: Record<string, string>;
};

type KeycloakUserRepresentation = {
  id?: string;
  username?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  enabled?: boolean;
};

@Injectable()
export class KeycloakAdminService {
  private accessToken: string | null = null;
  private tokenExpiresAt = 0;

  constructor(private readonly configService: ConfigService) {}

  private get baseUrl(): string {
    return this.configService.getOrThrow<string>('app.keycloakAdminBaseUrl').replace(/\/$/, '');
  }

  private get realm(): string {
    return this.configService.getOrThrow<string>('app.keycloakRealm');
  }

  private assertConfigured(): void {
    const clientSecret = this.configService.get<string>('app.keycloakAdminClientSecret') ?? '';
    const username = this.configService.get<string>('app.keycloakAdminUsername') ?? '';
    const password = this.configService.get<string>('app.keycloakAdminPassword') ?? '';
    if (!clientSecret && (!username || !password)) {
      throw new ServiceUnavailableException({
        message: 'Keycloak admin credentials are not configured.',
        errorCode: 'KEYCLOAK_ADMIN_NOT_CONFIGURED',
        suggestedAction: 'Set KEYCLOAK_ADMIN_CLIENT_SECRET or KEYCLOAK_ADMIN_USERNAME/PASSWORD.',
      });
    }
  }

  private async getToken(): Promise<string> {
    this.assertConfigured();
    const now = Math.floor(Date.now() / 1000);
    if (this.accessToken && this.tokenExpiresAt - 15 > now) {
      return this.accessToken;
    }

    const adminRealm = this.configService.getOrThrow<string>('app.keycloakAdminRealm');
    const clientId = this.configService.getOrThrow<string>('app.keycloakAdminClientId');
    const clientSecret = this.configService.get<string>('app.keycloakAdminClientSecret') ?? '';
    const username = this.configService.get<string>('app.keycloakAdminUsername') ?? '';
    const password = this.configService.get<string>('app.keycloakAdminPassword') ?? '';
    const body = new URLSearchParams();
    body.set('client_id', clientId);
    if (clientSecret) {
      body.set('grant_type', 'client_credentials');
      body.set('client_secret', clientSecret);
    } else {
      body.set('grant_type', 'password');
      body.set('username', username);
      body.set('password', password);
    }

    const response = await fetch(`${this.baseUrl}/realms/${adminRealm}/protocol/openid-connect/token`, {
      method: 'POST',
      signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!response.ok) {
      throw new ServiceUnavailableException({
        message: 'Keycloak admin token request failed.',
        errorCode: 'KEYCLOAK_ADMIN_TOKEN_FAILED',
        details: await response.text().catch(() => ''),
      });
    }

    const payload = await response.json() as { access_token?: string; expires_in?: number };
    if (!payload.access_token) {
      throw new ServiceUnavailableException({
        message: 'Keycloak admin token response did not include access_token.',
        errorCode: 'KEYCLOAK_ADMIN_TOKEN_INVALID',
      });
    }

    this.accessToken = payload.access_token;
    this.tokenExpiresAt = now + Number(payload.expires_in ?? 60);
    return this.accessToken;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await this.getToken();
    const response = await fetch(`${this.baseUrl}/admin/realms/${this.realm}${path}`, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(5000),
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new ServiceUnavailableException({
        message: `Keycloak admin request failed with ${response.status}.`,
        errorCode: 'KEYCLOAK_ADMIN_REQUEST_FAILED',
        details: text.slice(0, 1000),
      });
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return response.json() as Promise<T>;
  }

  async resetPassword(keycloakUserId: string, password: string, temporary = true): Promise<void> {
    if (password.length < 8) {
      throw new BadRequestException({
        message: 'Password must be at least 8 characters.',
        errorCode: 'PASSWORD_TOO_SHORT',
        suggestedAction: 'Choose a stronger temporary password.',
      });
    }

    await this.request<void>(`/users/${encodeURIComponent(keycloakUserId)}/reset-password`, {
      method: 'PUT',
      body: JSON.stringify({
        type: 'password',
        temporary,
        value: password,
      }),
    });
  }

  async createUser(input: {
    email: string;
    name: string;
    password?: string;
    temporaryPassword?: boolean;
  }): Promise<{ id: string }> {
    const email = input.email.toLowerCase();
    const [firstName, ...rest] = input.name.trim().split(/\s+/);
    const response = await this.rawRequest('/users', {
      method: 'POST',
      body: JSON.stringify({
        username: email,
        email,
        firstName: firstName || input.name,
        lastName: rest.join(' '),
        enabled: true,
        emailVerified: false,
        requiredActions: input.password ? ['UPDATE_PASSWORD'] : ['UPDATE_PASSWORD', 'VERIFY_EMAIL'],
      }),
    });

    const location = response.headers.get('location');
    const idFromLocation = location?.split('/').pop();
    const id = idFromLocation || await this.findUserIdByEmail(email);
    if (!id) {
      throw new ServiceUnavailableException({
        message: 'Keycloak user was created but its ID could not be resolved.',
        errorCode: 'KEYCLOAK_USER_ID_NOT_RESOLVED',
      });
    }

    if (input.password) {
      await this.resetPassword(id, input.password, input.temporaryPassword ?? true);
    }

    return { id };
  }

  private async rawRequest(path: string, init: RequestInit = {}): Promise<Response> {
    const token = await this.getToken();
    const response = await fetch(`${this.baseUrl}/admin/realms/${this.realm}${path}`, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(5000),
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new ServiceUnavailableException({
        message: `Keycloak admin request failed with ${response.status}.`,
        errorCode: 'KEYCLOAK_ADMIN_REQUEST_FAILED',
        details: text.slice(0, 1000),
      });
    }
    return response;
  }

  private async findUserIdByEmail(email: string): Promise<string | null> {
    const users = await this.request<KeycloakUserRepresentation[]>(`/users?email=${encodeURIComponent(email)}&exact=true`);
    return users.find((user) => user.email?.toLowerCase() === email.toLowerCase())?.id ?? users[0]?.id ?? null;
  }

  async listUserSessions(keycloakUserId: string): Promise<KeycloakSession[]> {
    return this.request<KeycloakSession[]>(`/users/${encodeURIComponent(keycloakUserId)}/sessions`);
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.request<void>(`/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
  }

  async logoutUser(keycloakUserId: string): Promise<void> {
    await this.request<void>(`/users/${encodeURIComponent(keycloakUserId)}/logout`, { method: 'POST' });
  }
}
