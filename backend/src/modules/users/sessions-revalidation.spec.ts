import { SessionsService } from './sessions.service';
import { describe, expect, it, beforeEach } from '@jest/globals';
import type { Repository } from 'typeorm';
import type { UserSessionEntity } from '@entities/user-session.entity';
import type { UserEntity } from '@entities/user.entity';
import { UserAccountStatus } from '@entities/enums';

describe('Read-only session revalidation', () => {
  let sessionResult: UserSessionEntity | null = null;
  let saveCalls = 0;
  let findOneArgs: unknown = null;

  const repo = {
    findOne: async (args: unknown) => {
      findOneArgs = args;
      return sessionResult;
    },
    save: async () => {
      saveCalls++;
    },
  } as unknown as Repository<UserSessionEntity>;

  const sessions = new SessionsService(repo, {} as Repository<UserEntity>);

  beforeEach(() => {
    sessionResult = null;
    saveCalls = 0;
    findOneArgs = null;
  });

  it('rejects a revoked session without touching or resurrecting it', async () => {
    sessionResult = { revokedAt: new Date(), expiresAt: new Date(Date.now() + 60000) } as UserSessionEntity;
    await expect(
      sessions.assertExistingSession({ userId: 'u', tokenIat: 1, tokenExp: 2, keycloakSessionId: 'sid' }),
    ).rejects.toThrow('no longer active');
    expect(saveCalls).toBe(0);
  });

  it('rejects expired or missing sessions', async () => {
    sessionResult = { revokedAt: null, expiresAt: new Date(0) } as UserSessionEntity;
    await expect(
      sessions.assertExistingSession({ userId: 'u', tokenIat: 1, tokenExp: 2, keycloakSessionId: null }),
    ).rejects.toThrow();
    sessionResult = null;
    await expect(
      sessions.assertExistingSession({ userId: 'u', tokenIat: 1, tokenExp: 2, keycloakSessionId: null }),
    ).rejects.toThrow();
  });

  it('allows an existing active session without writing to the database', async () => {
    sessionResult = { revokedAt: null, expiresAt: new Date(Date.now() + 60000) } as UserSessionEntity;
    await sessions.assertExistingSession({ userId: 'u', tokenIat: 1, tokenExp: 2, keycloakSessionId: 'sid' });
    expect(findOneArgs).toEqual({ where: { userId: 'u', keycloakSessionId: 'sid' }, order: { lastSeenAt: 'DESC' } });
    expect(saveCalls).toBe(0);
  });
});

describe('Session touch concurrent with revocation', () => {
  const params = {
    userId: 'u',
    tokenIat: 1,
    tokenExp: Math.floor(Date.now() / 1000) + 60,
    keycloakSessionId: 'sid',
    ipAddress: null,
    userAgent: null,
  };

  function setup(affected: number, revokedAfterTouch = false) {
    const active = { id: 's', revokedAt: null, keycloakSessionId: 'sid' } as UserSessionEntity;
    let saveCalls = 0;
    const builder = {
      update() {
        return this;
      },
      set() {
        return this;
      },
      where() {
        return this;
      },
      execute: async () => ({ affected }),
    };
    const repository = {
      findOne: async () => active,
      findOneByOrFail: async () =>
        ({ ...active, revokedAt: revokedAfterTouch ? new Date() : null } as UserSessionEntity),
      createQueryBuilder: () => builder,
      save: async () => {
        saveCalls++;
      },
    };
    const users = {
      findOne: async () => ({ status: UserAccountStatus.ACTIVE } as UserEntity),
    };
    return {
      service: new SessionsService(
        repository as unknown as Repository<UserSessionEntity>,
        users as unknown as Repository<UserEntity>,
      ),
      getSaveCalls: () => saveCalls,
    };
  }

  it('rejects when revocation wins before the update', async () => {
    const { service, getSaveCalls } = setup(0);
    await expect(service.createOrTouch(params)).rejects.toThrow('revoked');
    expect(getSaveCalls()).toBe(0);
  });

  it('rejects when revocation is observed after the update', async () => {
    const { service, getSaveCalls } = setup(1, true);
    await expect(service.createOrTouch(params)).rejects.toThrow('revoked');
    expect(getSaveCalls()).toBe(0);
  });

  it('touches an active session without saving a stale entity', async () => {
    const { service, getSaveCalls } = setup(1);
    await expect(service.createOrTouch(params)).resolves.toMatchObject({
      isNewSession: false,
      session: { revokedAt: null },
    });
    expect(getSaveCalls()).toBe(0);
  });
});
