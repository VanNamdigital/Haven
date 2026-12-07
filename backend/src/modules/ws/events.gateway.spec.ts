import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { EventsGateway } from './events.gateway';
import { ConnectionLease } from './connection-lease';
import type { Socket } from 'socket.io';
import type { AuthService } from '@modules/auth/auth.service';
import type { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import type { AuthenticatedUser } from '@common/decorators/current-user.decorator';

function createSpy<Ret = unknown>(
  impl?: (...args: unknown[]) => Ret,
): { (...args: unknown[]): Ret; calls: unknown[][] } {
  const calls: unknown[][] = [];
  const fn = (...args: unknown[]): Ret => {
    calls.push(args);
    return impl ? impl(...args) : (undefined as unknown as Ret);
  };
  fn.calls = calls;
  return fn;
}

interface MockSocketState {
  id: string;
  connected: boolean;
  rooms: Set<string>;
  emitted: Array<{ event: string; data: unknown }>;
  disconnectCalls: Array<[boolean | undefined]>;
  joinCalls: string[];
  leaveCalls: string[];
  client: Socket;
}

function createMockSocket(id: string, token?: string): MockSocketState {
  const rooms = new Set<string>();
  const emitted: Array<{ event: string; data: unknown }> = [];
  const disconnectCalls: Array<[boolean | undefined]> = [];
  const joinCalls: string[] = [];
  const leaveCalls: string[] = [];

  const state: MockSocketState = {
    id,
    connected: true,
    rooms,
    emitted,
    disconnectCalls,
    joinCalls,
    leaveCalls,
    client: null as unknown as Socket,
  };

  const client = {
    id,
    get connected() {
      return state.connected;
    },
    rooms,
    handshake: {
      auth: token ? { token } : {},
      headers: {},
    },
    data: {},
    emit: (event: string, data: unknown) => {
      emitted.push({ event, data });
      return true;
    },
    join: async (room: string) => {
      joinCalls.push(room);
      rooms.add(room);
    },
    leave: async (room: string) => {
      leaveCalls.push(room);
      rooms.delete(room);
    },
    disconnect: (close?: boolean) => {
      disconnectCalls.push([close]);
      state.connected = false;
    },
  } as unknown as Socket;

  state.client = client;
  return state;
}

describe('ConnectionLease', () => {
  it('enforces maximum 5 connections per user in fallback in-memory mode', async () => {
    const lease = new ConnectionLease();
    const userId = 'user-limit-test-1';

    // First 5 leases succeed
    for (let i = 1; i <= 5; i++) {
      const acquired = await lease.claim(userId, `lease-${i}`);
      expect(acquired).toBe(true);
    }

    // 6th lease exceeds the limit and fails
    const sixth = await lease.claim(userId, 'lease-6');
    expect(sixth).toBe(false);
    expect(await lease.getActiveCount(userId)).toBe(5);

    // Releasing one lease frees up a slot
    await lease.release(userId, 'lease-2');
    expect(await lease.getActiveCount(userId)).toBe(4);

    const retrySixth = await lease.claim(userId, 'lease-6');
    expect(retrySixth).toBe(true);
    expect(await lease.getActiveCount(userId)).toBe(5);
  });

  it('allows renewal of an active lease and rejects non-existent leases', async () => {
    const lease = new ConnectionLease();
    const userId = 'user-limit-test-2';

    await lease.claim(userId, 'lease-renew-1');
    expect(await lease.renew(userId, 'lease-renew-1')).toBe(true);
    expect(await lease.renew(userId, 'non-existent-lease')).toBe(false);
  });

  it('delegates to Redis Lua scripts when Redis instance is provided', async () => {
    const evalSpy = createSpy(async () => 1);
    const zremSpy = createSpy(async () => 1);

    const mockRedis = {
      eval: evalSpy,
      zrem: zremSpy,
      time: async () => ['1700000000', '0'],
      zremrangebyscore: async () => 0,
      zcard: async () => 3,
    };

    const lease = new ConnectionLease(mockRedis as never);
    const userId = 'user-redis-test';

    const claimed = await lease.claim(userId, 'lease-redis-1');
    expect(claimed).toBe(true);
    expect(evalSpy.calls.length).toBe(1);
    expect(evalSpy.calls[0][1]).toBe(1);
    expect(evalSpy.calls[0][2]).toBe(`haven:ws:connections:{${userId}}`);
    expect(evalSpy.calls[0][3]).toBe('lease-redis-1');

    await lease.release(userId, 'lease-redis-1');
    expect(zremSpy.calls.length).toBe(1);
    expect(zremSpy.calls[0]).toEqual([`haven:ws:connections:{${userId}}`, 'lease-redis-1']);
  });
});

describe('EventsGateway', () => {
  let gateway: EventsGateway;
  let authValidateHandler: (token: string) => Promise<AuthenticatedUser>;
  let workspaceAccessHandler: (userId: string, workspaceId: string) => Promise<boolean>;
  let configService: ConfigService;

  beforeEach(() => {
    authValidateHandler = async () => {
      throw new Error('Default validate unhandled');
    };
    workspaceAccessHandler = async () => false;
    configService = new ConfigService();

    const mockAuthService = {
      validateAccessToken: async (token: string) => authValidateHandler(token),
    };
    const mockWorkspaceAccessService = {
      hasPermissions: async (userId: string, workspaceId: string) =>
        workspaceAccessHandler(userId, workspaceId),
    };

    gateway = new EventsGateway(
      mockAuthService as unknown as AuthService,
      mockWorkspaceAccessService as unknown as WorkspaceAccessService,
      configService,
    );
  });

  afterEach(async () => {
    await gateway.onModuleDestroy();
  });

  describe('handleConnection', () => {
    it('rejects connection if no token is provided', async () => {
      const mockSock = createMockSocket('sock-1');
      await gateway.handleConnection(mockSock.client);

      expect(mockSock.disconnectCalls.length).toBe(1);
      expect(mockSock.disconnectCalls[0]).toEqual([true]);
      expect(mockSock.emitted).toContainEqual({
        event: 'error',
        data: {
          code: 'WS_AUTH_REQUIRED',
          message: 'Authentication token required.',
        },
      });
    });

    it('rejects connection if token is expired', async () => {
      const mockSock = createMockSocket('sock-2', 'expired-token');
      authValidateHandler = async () =>
        ({
          id: 'user-expired',
          tokenExpiresAt: Math.floor(Date.now() / 1000) - 60, // 60 seconds ago
        }) as AuthenticatedUser;

      await gateway.handleConnection(mockSock.client);

      expect(mockSock.disconnectCalls.length).toBe(1);
      expect(mockSock.disconnectCalls[0]).toEqual([true]);
      expect(mockSock.emitted).toContainEqual({
        event: 'error',
        data: {
          code: 'WS_TOKEN_EXPIRED',
          message: 'Token has expired.',
        },
      });
    });

    it('accepts connection with valid token and arms expiry', async () => {
      const mockSock = createMockSocket('sock-3', 'valid-token');
      const nowSec = Math.floor(Date.now() / 1000);
      authValidateHandler = async () =>
        ({
          id: 'user-valid',
          tokenExpiresAt: nowSec + 3600,
        }) as AuthenticatedUser;

      await gateway.handleConnection(mockSock.client);

      expect(mockSock.joinCalls).toContain('user:user-valid');
      expect(mockSock.emitted).toContainEqual({
        event: 'connected',
        data: { userId: 'user-valid' },
      });
    });

    it('enforces 5 concurrent connections limit per user', async () => {
      const userId = 'user-multi-conn';
      const nowSec = Math.floor(Date.now() / 1000);
      authValidateHandler = async () =>
        ({
          id: userId,
          tokenExpiresAt: nowSec + 3600,
        }) as AuthenticatedUser;

      // Connect 5 sockets for the same user
      for (let i = 1; i <= 5; i++) {
        const sock = createMockSocket(`sock-limit-${i}`, `token-${i}`);
        await gateway.handleConnection(sock.client);
        expect(sock.disconnectCalls.length).toBe(0);
      }

      // 6th connection should be rejected with WS_CONNECTION_LIMIT
      const sixthSock = createMockSocket('sock-limit-6', 'token-6');
      await gateway.handleConnection(sixthSock.client);

      expect(sixthSock.disconnectCalls.length).toBe(1);
      expect(sixthSock.disconnectCalls[0]).toEqual([true]);
      expect(sixthSock.emitted).toContainEqual({
        event: 'error',
        data: {
          code: 'WS_CONNECTION_LIMIT',
          message: 'Maximum concurrent WebSocket connections reached.',
        },
      });

      // Disconnect one of the initial 5 sockets
      const firstSock = createMockSocket('sock-limit-1');
      gateway.handleDisconnect(firstSock.client);

      // 7th connection should now succeed
      const seventhSock = createMockSocket('sock-limit-7', 'token-7');
      await gateway.handleConnection(seventhSock.client);
      expect(seventhSock.disconnectCalls.length).toBe(0);
      expect(seventhSock.emitted).toContainEqual({
        event: 'connected',
        data: { userId },
      });
    });
  });

  describe('token expiry and refresh', () => {
    it('successfully refreshes token with token:refresh message', async () => {
      const mockSock = createMockSocket('sock-refresh', 'old-token');
      const nowSec = Math.floor(Date.now() / 1000);
      authValidateHandler = async () =>
        ({
          id: 'user-refresh',
          tokenExpiresAt: nowSec + 60,
        }) as AuthenticatedUser;

      await gateway.handleConnection(mockSock.client);

      // Now send token:refresh with new token
      const newExpirySec = nowSec + 3600;
      authValidateHandler = async (t: string) => {
        if (t === 'new-token') {
          return {
            id: 'user-refresh',
            tokenExpiresAt: newExpirySec,
          } as AuthenticatedUser;
        }
        throw new Error('Unexpected token');
      };

      const result = await gateway.handleTokenRefresh(mockSock.client, { token: 'new-token' });
      expect(result.refreshed).toBe(true);
      expect(result.expiresAt).toBe(newExpirySec * 1000);
    });

    it('rejects token refresh and disconnects if new token is invalid', async () => {
      const mockSock = createMockSocket('sock-bad-refresh', 'initial-token');
      const nowSec = Math.floor(Date.now() / 1000);
      authValidateHandler = async () =>
        ({
          id: 'user-refresh-fail',
          tokenExpiresAt: nowSec + 60,
        }) as AuthenticatedUser;

      await gateway.handleConnection(mockSock.client);

      // Bad token rejection
      authValidateHandler = async () => {
        throw new Error('Token signature invalid');
      };

      const result = await gateway.handleTokenRefresh(mockSock.client, { token: 'corrupt-token' });
      expect(result.refreshed).toBe(false);
      expect(mockSock.disconnectCalls.length).toBe(1);
      expect(mockSock.emitted).toContainEqual({
        event: 'error',
        data: {
          code: 'WS_TOKEN_REFRESH_FAILED',
          message: 'Token refresh failed; disconnecting.',
        },
      });
    });
  });

  describe('workspace permissions & eviction', () => {
    it('evicts socket from workspace room during refreshConnections if permission revoked', async () => {
      const mockSock = createMockSocket('sock-ws-perm', 'valid-ws-token');
      const nowSec = Math.floor(Date.now() / 1000);
      const workspaceId = '11111111-1111-1111-1111-111111111111';

      authValidateHandler = async () =>
        ({
          id: 'user-perm-test',
          tokenExpiresAt: nowSec + 3600,
        }) as AuthenticatedUser;
      workspaceAccessHandler = async () => true;

      await gateway.handleConnection(mockSock.client);
      await gateway.handleWorkspaceJoin(mockSock.client, { workspaceId });

      expect(mockSock.rooms.has(`workspace:${workspaceId}`)).toBe(true);

      // Revoke permission
      workspaceAccessHandler = async () => false;

      // Run refreshConnections sweep
      await gateway.refreshConnections();

      expect(mockSock.rooms.has(`workspace:${workspaceId}`)).toBe(false);
      expect(mockSock.emitted).toContainEqual({
        event: 'workspace:evicted',
        data: {
          workspaceId,
          reason: 'Access to workspace revoked.',
        },
      });
    });

    it('disconnects socket during refreshConnections if account deactivated or locked', async () => {
      const mockSock = createMockSocket('sock-deactivated', 'valid-initial-token');
      const nowSec = Math.floor(Date.now() / 1000);

      authValidateHandler = async () =>
        ({
          id: 'user-deactivated',
          tokenExpiresAt: nowSec + 3600,
        }) as AuthenticatedUser;

      await gateway.handleConnection(mockSock.client);

      // Account is locked/deactivated in DB
      authValidateHandler = async () => {
        throw new Error('User account is locked.');
      };

      await gateway.refreshConnections();

      expect(mockSock.disconnectCalls.length).toBe(1);
      expect(mockSock.emitted).toContainEqual({
        event: 'error',
        data: {
          code: 'WS_SESSION_EXPIRED',
          message: 'Realtime session expired or user deactivated.',
        },
      });
    });

    it('disconnectUser explicitly terminates active sockets for targeted user', async () => {
      const mockSock = createMockSocket('sock-direct-disc', 'token-direct');
      const nowSec = Math.floor(Date.now() / 1000);
      const targetUser = 'user-to-disconnect';

      authValidateHandler = async () =>
        ({
          id: targetUser,
          tokenExpiresAt: nowSec + 3600,
        }) as AuthenticatedUser;

      await gateway.handleConnection(mockSock.client);

      await gateway.disconnectUser(targetUser, 'Administrative lockout');

      expect(mockSock.disconnectCalls.length).toBe(1);
      expect(mockSock.emitted).toContainEqual({
        event: 'error',
        data: {
          code: 'WS_DISCONNECTED',
          message: 'Administrative lockout',
        },
      });
    });

    it('evictUserFromWorkspace explicitly removes user from workspace room', async () => {
      const mockSock = createMockSocket('sock-direct-evict', 'token-evict');
      const nowSec = Math.floor(Date.now() / 1000);
      const targetUser = 'user-to-evict';
      const workspaceId = '22222222-2222-2222-2222-222222222222';

      authValidateHandler = async () =>
        ({
          id: targetUser,
          tokenExpiresAt: nowSec + 3600,
        }) as AuthenticatedUser;
      workspaceAccessHandler = async () => true;

      await gateway.handleConnection(mockSock.client);
      await gateway.handleWorkspaceJoin(mockSock.client, { workspaceId });

      expect(mockSock.rooms.has(`workspace:${workspaceId}`)).toBe(true);

      await gateway.evictUserFromWorkspace(targetUser, workspaceId, 'Removed from group');

      expect(mockSock.rooms.has(`workspace:${workspaceId}`)).toBe(false);
      expect(mockSock.emitted).toContainEqual({
        event: 'workspace:evicted',
        data: {
          workspaceId,
          reason: 'Removed from group',
        },
      });
    });
  });
});
