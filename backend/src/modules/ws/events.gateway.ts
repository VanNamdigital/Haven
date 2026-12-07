import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Inject, Logger, OnModuleDestroy, OnModuleInit, forwardRef } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { Interval } from '@nestjs/schedule';
import { ConnectionLease } from './connection-lease';
import { createRedisConnection } from '@common/redis-connection';
import { Server, Socket } from 'socket.io';
import { AuthService } from '@modules/auth/auth.service';
import { Permission } from '@common/decorators/permissions.decorator';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import type { RealtimePublisherPort } from '@platform/ports';

interface ConnectionState {
  client: Socket;
  userId: string;
  token: string;
  leaseId: string;
  expiresAt: number;
  expiryTimer?: ReturnType<typeof setTimeout>;
  validation?: Promise<void>;
}

@WebSocketGateway({
  cors: {
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:5173').split(','),
  },
})
export class EventsGateway
  implements OnGatewayConnection, OnGatewayDisconnect, RealtimePublisherPort, OnModuleInit, OnModuleDestroy
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(EventsGateway.name);
  private readonly connections = new Map<string, ConnectionState>();
  private lease: ConnectionLease = new ConnectionLease();
  private refreshing = false;
  private publisher?: Redis;
  private subscriber?: Redis;
  private readonly channel = 'haven:realtime:v1';

  constructor(
    @Inject(forwardRef(() => AuthService))
    private readonly authService: AuthService,
    private readonly workspaceAccessService: WorkspaceAccessService,
    private readonly config: ConfigService = new ConfigService(),
  ) {}

  async onModuleInit(): Promise<void> {
    const redisUrl = this.config.get<string>('app.redisUrl');
    if (!redisUrl) {
      if (this.config.get<string>('app.nodeEnv') === 'production') throw new Error('Production realtime requires the shared Redis broker.');
      return;
    }

    this.publisher = createRedisConnection(redisUrl, {
      maxRetriesPerRequest: 1,
      connectTimeout: 5000,
      commandTimeout: 5000,
    });
    this.lease = new ConnectionLease(this.publisher);
    this.subscriber = createRedisConnection(redisUrl, {
      maxRetriesPerRequest: 1,
      connectTimeout: 5000,
      commandTimeout: 5000,
    });

    for (const client of [this.publisher, this.subscriber]) {
      client.on('error', () => this.logger.warn('Realtime broker is unavailable.'));
    }

    this.subscriber.on('message', (channel, message) => {
      if (channel !== this.channel || Buffer.byteLength(message) > 256 * 1024) return;
      try {
        const item = JSON.parse(message);
        if (item.type === 'control') {
          if (item.action === 'disconnect_user' && typeof item.userId === 'string') {
            this.localDisconnectUser(item.userId, item.reason);
            return;
          }
          if (
            item.action === 'evict_user_workspace' &&
            typeof item.userId === 'string' &&
            typeof item.workspaceId === 'string'
          ) {
            this.localEvictUserFromWorkspace(item.userId, item.workspaceId, item.reason);
            return;
          }
          return;
        }

        if (
          !this.server ||
          !/^(user|workspace):[0-9a-f-]{36}$/i.test(item.room) ||
          !/^[a-zA-Z0-9_.:-]{1,100}$/.test(item.event)
        ) {
          return;
        }
        void this.deliver(item.room, item.event, item.payload).catch(() =>
          this.logger.warn('Realtime delivery failed.'),
        );
      } catch {
        this.logger.warn('Invalid realtime broker message.');
      }
    });

    await this.subscriber.subscribe(this.channel);
  }

  async onModuleDestroy(): Promise<void> {
    for (const state of this.connections.values()) {
      clearTimeout(state.expiryTimer);
      state.client.disconnect(true);
    }
    this.connections.clear();
    await Promise.all(
      [this.publisher, this.subscriber]
        .filter((client): client is Redis => Boolean(client))
        .map(async (client) => {
          try {
            await client.quit();
          } finally {
            client.disconnect();
          }
        }),
    );
  }

  private async publish(room: string, event: string, payload: unknown): Promise<void> {
    if (!/^(user|workspace):[0-9a-f-]{36}$/i.test(room) || !/^[a-zA-Z0-9_.:-]{1,100}$/.test(event)) {
      throw new Error('Invalid realtime destination.');
    }
    const message = JSON.stringify({ room, event, payload });
    if (Buffer.byteLength(message) > 256 * 1024) throw new Error('Realtime message exceeds limit.');
    if (this.publisher) {
      await this.publisher.publish(this.channel, message);
      return;
    }
    if (!this.server) throw new Error('Realtime publisher is unavailable.');
    await this.deliver(room, event, payload);
  }

  /** Every recipient is checked before delivery, including cross-replica events. */
  private async deliver(room: string, event: string, payload: unknown): Promise<void> {
    const recipients = [...this.connections.values()].filter((state) => state.client.rooms.has(room));
    for (let start = 0; start < recipients.length; start += 10) {
      await Promise.all(
        recipients.slice(start, start + 10).map(async (state) => {
          try {
            await this.revalidate(state.client);
            if (room.startsWith('workspace:')) {
              const workspaceId = room.slice('workspace:'.length);
              const hasAccess = await this.workspaceAccessService.hasPermissions(
                state.userId,
                workspaceId,
                [Permission.VIEW],
              );
              if (!hasAccess) {
                state.client.emit('workspace:evicted', {
                  workspaceId,
                  reason: 'Access to workspace revoked.',
                });
                await state.client.leave(room);
                return;
              }
            }
            if (state.client.connected && state.client.rooms.has(room)) {
              state.client.emit(event, payload);
            }
          } catch {
            state.client.disconnect(true);
          }
        }),
      );
    }
  }

  private async revalidate(client: Socket): Promise<void> {
    const state = this.connections.get(client.id);
    if (!state || state.expiresAt <= Date.now()) {
      throw new Error('Realtime session is unavailable.');
    }
    if (!state.validation) {
      state.validation = (async () => {
        const user = await this.authService.validateAccessToken(state.token, undefined, true);
        if (
          user.id !== state.userId ||
          user.tokenExpiresAt * 1000 <= Date.now() ||
          !(await this.lease.renew(state.userId, state.leaseId))
        ) {
          throw new Error('Realtime session or lease expired.');
        }
      })().finally(() => {
        state.validation = undefined;
      });
    }
    await state.validation;
  }

  private armExpiry(client: Socket): void {
    const state = this.connections.get(client.id);
    if (!state) return;
    state.expiryTimer = setTimeout(() => {
      if (state.expiresAt <= Date.now()) {
        client.emit('error', { code: 'WS_TOKEN_EXPIRED', message: 'Token has expired.' });
        client.disconnect(true);
      } else {
        this.armExpiry(client);
      }
    }, Math.max(1, Math.min(state.expiresAt - Date.now(), 2_147_483_647)));
    state.expiryTimer.unref();
  }

  @Interval(10_000)
  async refreshConnections(): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    try {
      const clients = [...this.connections.values()].map((state) => state.client);
      for (let start = 0; start < clients.length; start += 10) {
        await Promise.all(
          clients.slice(start, start + 10).map(async (client) => {
            try {
              await this.revalidate(client);
              const state = this.connections.get(client.id);
              if (!state) return;
              for (const room of [...client.rooms]) {
                if (room.startsWith('workspace:')) {
                  const workspaceId = room.slice('workspace:'.length);
                  const hasAccess = await this.workspaceAccessService.hasPermissions(
                    state.userId,
                    workspaceId,
                    [Permission.VIEW],
                  );
                  if (!hasAccess) {
                    client.emit('workspace:evicted', {
                      workspaceId,
                      reason: 'Access to workspace revoked.',
                    });
                    await client.leave(room);
                  }
                }
              }
            } catch {
              client.emit('error', {
                code: 'WS_SESSION_EXPIRED',
                message: 'Realtime session expired or user deactivated.',
              });
              client.disconnect(true);
            }
          }),
        );
      }
    } finally {
      this.refreshing = false;
    }
  }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token =
        (client.handshake.auth?.token as string | undefined) ??
        this.extractBearer(client.handshake.headers.authorization as string | undefined);

      if (!token) {
        client.emit('error', { code: 'WS_AUTH_REQUIRED', message: 'Authentication token required.' });
        client.disconnect(true);
        return;
      }

      const user = await this.authService.validateAccessToken(token);
      const leaseId = randomUUID();
      if (!Number.isFinite(user.tokenExpiresAt) || user.tokenExpiresAt * 1000 <= Date.now()) {
        client.emit('error', { code: 'WS_TOKEN_EXPIRED', message: 'Token has expired.' });
        client.disconnect(true);
        return;
      }

      await this.authService.validateAccessToken(token, undefined, true);

      if (!(await this.lease.claim(user.id, leaseId))) {
        client.emit('error', {
          code: 'WS_CONNECTION_LIMIT',
          message: 'Maximum concurrent WebSocket connections reached.',
        });
        client.disconnect(true);
        return;
      }

      if (!client.connected) {
        await this.lease.release(user.id, leaseId);
        return;
      }

      this.connections.set(client.id, {
        client,
        userId: user.id,
        token,
        leaseId,
        expiresAt: user.tokenExpiresAt * 1000,
      });
      client.data.userId = user.id;
      await client.join(`user:${user.id}`);
      this.armExpiry(client);
      client.emit('connected', { userId: user.id });
    } catch {
      this.logger.warn('WebSocket authentication or broker validation failed.');
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    const state = this.connections.get(client.id);
    if (!state) return;
    clearTimeout(state.expiryTimer);
    this.connections.delete(client.id);
    void this.lease
      .release(state.userId, state.leaseId)
      .catch(() => this.logger.warn('Connection lease release deferred to TTL.'));
  }

  emitToUser(userId: string, event: string, payload: unknown): Promise<void> {
    return this.publish(`user:${userId}`, event, payload);
  }

  emitToWorkspace(workspaceId: string, event: string, payload: unknown): Promise<void> {
    return this.publish(`workspace:${workspaceId}`, event, payload);
  }

  async disconnectUser(userId: string, reason?: string): Promise<void> {
    const payload = { type: 'control', action: 'disconnect_user', userId, reason };
    if (this.publisher) {
      await this.publisher.publish(this.channel, JSON.stringify(payload));
    }
    this.localDisconnectUser(userId, reason);
  }

  async evictUserFromWorkspace(userId: string, workspaceId: string, reason?: string): Promise<void> {
    const payload = { type: 'control', action: 'evict_user_workspace', userId, workspaceId, reason };
    if (this.publisher) {
      await this.publisher.publish(this.channel, JSON.stringify(payload));
    }
    this.localEvictUserFromWorkspace(userId, workspaceId, reason);
  }

  private localDisconnectUser(userId: string, reason?: string): void {
    const matching = [...this.connections.values()].filter((state) => state.userId === userId);
    for (const state of matching) {
      state.client.emit('error', {
        code: 'WS_DISCONNECTED',
        message: reason ?? 'User session terminated.',
      });
      state.client.disconnect(true);
    }
  }

  private localEvictUserFromWorkspace(userId: string, workspaceId: string, reason?: string): void {
    const room = `workspace:${workspaceId}`;
    const matching = [...this.connections.values()].filter(
      (state) => state.userId === userId && state.client.rooms.has(room),
    );
    for (const state of matching) {
      state.client.emit('workspace:evicted', {
        workspaceId,
        reason: reason ?? 'Access to workspace revoked.',
      });
      void state.client.leave(room);
    }
  }

  @SubscribeMessage('token:refresh')
  async handleTokenRefresh(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { token: string },
  ): Promise<{ refreshed: boolean; expiresAt?: number; error?: { code: string; message: string } }> {
    const state = this.connections.get(client.id);
    if (!state) {
      client.disconnect(true);
      return { refreshed: false, error: { code: 'WS_SESSION_NOT_FOUND', message: 'Connection not tracked.' } };
    }
    if (!body?.token || typeof body.token !== 'string') {
      return { refreshed: false, error: { code: 'WS_INVALID_TOKEN', message: 'Token string required.' } };
    }
    try {
      if (!client.connected || state.expiresAt <= Date.now()) throw new Error('Connection is no longer active.');
      const user = await this.authService.validateAccessToken(body.token, undefined, true);
      if (user.id !== state.userId) {
        throw new Error('Token subject mismatch.');
      }
      if (!Number.isFinite(user.tokenExpiresAt) || user.tokenExpiresAt * 1000 <= Date.now()) {
        throw new Error('New token is already expired.');
      }
      if (!client.connected || this.connections.get(client.id) !== state || !(await this.lease.renew(state.userId, state.leaseId))) throw new Error('Connection lease expired.');
      state.token = body.token;
      state.expiresAt = user.tokenExpiresAt * 1000;
      clearTimeout(state.expiryTimer);
      this.armExpiry(client);
      return { refreshed: true, expiresAt: state.expiresAt };
    } catch {
      client.emit('error', { code: 'WS_TOKEN_REFRESH_FAILED', message: 'Token refresh failed; disconnecting.' });
      client.disconnect(true);
      return { refreshed: false, error: { code: 'WS_TOKEN_REFRESH_FAILED', message: 'Token refresh failed.' } };
    }
  }

  @SubscribeMessage('workspace:join')
  async handleWorkspaceJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { workspaceId: string },
  ): Promise<{ joined?: string; error?: { code: string; message: string } }> {
    try {
      await this.revalidate(client);
    } catch {
      client.disconnect(true);
      return { error: { code: 'WS_AUTH_REQUIRED', message: 'Realtime session is no longer active.' } };
    }
    const userId = client.data.userId as string | undefined;
    if (!userId) {
      return {
        error: {
          code: 'WS_AUTH_REQUIRED',
          message: 'Authentication token required.',
        },
      };
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body?.workspaceId ?? '') ||
      client.rooms.size >= 102
    ) {
      return {
        error: {
          code: 'WS_WORKSPACE_REQUIRED',
          message: 'workspaceId is required.',
        },
      };
    }

    const allowed = await this.workspaceAccessService.hasPermissions(userId, body.workspaceId, [Permission.VIEW]);
    if (!allowed) {
      this.logger.warn(`Denied workspace join for user ${userId} on workspace ${body.workspaceId}`);
      client.emit('workspace:error', {
        code: 'WS_WORKSPACE_ACCESS_DENIED',
        message: 'You do not have permission to join this workspace channel.',
        workspaceId: body.workspaceId,
      });
      return {
        error: {
          code: 'WS_WORKSPACE_ACCESS_DENIED',
          message: 'You do not have permission to join this workspace channel.',
        },
      };
    }

    if (!client.connected) return { error: { code: 'WS_AUTH_REQUIRED', message: 'Connection closed.' } };
    await client.join(`workspace:${body.workspaceId}`);
    return { joined: body.workspaceId };
  }

  @SubscribeMessage('workspace:leave')
  handleWorkspaceLeave(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { workspaceId: string },
  ): { left: string } {
    client.leave(`workspace:${body.workspaceId}`);
    return { left: body.workspaceId };
  }

  private extractBearer(authorization?: string): string | null {
    if (!authorization || !authorization.startsWith('Bearer ')) {
      return null;
    }
    return authorization.slice('Bearer '.length).trim();
  }
}
