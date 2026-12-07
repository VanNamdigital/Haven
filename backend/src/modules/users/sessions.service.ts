import { ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, IsNull, Not, Repository } from 'typeorm';
import { UserSessionEntity } from '@entities/user-session.entity';
import { UserEntity } from '@entities/user.entity';
import { UserAccountStatus } from '@entities/enums';

type SessionTouchResult = {
  session: UserSessionEntity;
  isNewSession: boolean;
};

@Injectable()
export class SessionsService {
  constructor(
    @InjectRepository(UserSessionEntity)
    private readonly sessionRepository: Repository<UserSessionEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
  ) {}

  /** Read-only revalidation must never recreate/touch a revoked session. */
  async assertExistingSession(params: { userId: string; tokenIat: number; tokenExp: number; keycloakSessionId: string | null }): Promise<void> {
    const revoked = await this.sessionRepository.findOne({ where: params.keycloakSessionId
      ? { userId: params.userId, keycloakSessionId: params.keycloakSessionId, revokedAt: Not(IsNull()) }
      : { userId: params.userId, tokenIat: params.tokenIat, tokenExp: params.tokenExp, revokedAt: Not(IsNull()) } });
    if (revoked?.revokedAt) throw new UnauthorizedException({ message: 'This session is no longer active.', errorCode: 'SESSION_REVOKED' });
    const session = await this.sessionRepository.findOne({
      where: params.keycloakSessionId
        ? { userId: params.userId, keycloakSessionId: params.keycloakSessionId }
        : { userId: params.userId, tokenIat: params.tokenIat, tokenExp: params.tokenExp },
      order: { lastSeenAt: 'DESC' },
    });
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException({ message: 'This session is no longer active.', errorCode: 'SESSION_REVOKED' });
    }
  }

  async createOrTouch(params: {
    userId: string;
    tokenIat: number;
    tokenExp: number;
    keycloakSessionId?: string | null;
    ipAddress: string | null;
    userAgent: string | null;
  }): Promise<SessionTouchResult> {
    const user = await this.userRepository.findOne({ where: { id: params.userId } });
    if (user && user.status !== UserAccountStatus.ACTIVE) {
      throw new ForbiddenException({
        message: user.status === UserAccountStatus.LOCKED
          ? 'User account is locked.'
          : 'User account is deactivated.',
        errorCode: user.status === UserAccountStatus.LOCKED ? 'USER_LOCKED' : 'USER_DEACTIVATED',
        suggestedAction: 'Contact your administrator.',
      });
    }

    let existing: UserSessionEntity | null = null;

    if (params.keycloakSessionId) {
      existing = await this.sessionRepository.findOne({
        where: {
          userId: params.userId,
          keycloakSessionId: params.keycloakSessionId,
          revokedAt: IsNull(),
        },
        order: {
          lastSeenAt: 'DESC',
        },
      });
      existing ??= await this.sessionRepository.findOne({
        where: {
          userId: params.userId,
          keycloakSessionId: params.keycloakSessionId,
        },
        order: {
          lastSeenAt: 'DESC',
        },
      });
    } else {
      existing = await this.sessionRepository.findOne({
        where: {
          userId: params.userId,
          tokenIat: params.tokenIat,
          tokenExp: params.tokenExp,
        },
      });
    }

    const now = new Date();
    const expiresAt = new Date(params.tokenExp * 1000);

    if (existing) {
      if (existing.revokedAt) {
        throw new UnauthorizedException({
          message: 'This session has been revoked.',
          errorCode: 'SESSION_REVOKED',
          suggestedAction: 'Authenticate again and use the new access token.',
        });
      }
      const updated = await this.sessionRepository.createQueryBuilder().update().set({ tokenIat: params.tokenIat, tokenExp: params.tokenExp, expiresAt, lastSeenAt: now, ipAddress: params.ipAddress, userAgent: params.userAgent, keycloakSessionId: params.keycloakSessionId ?? existing.keycloakSessionId }).where('id=:id AND revoked_at IS NULL', { id: existing.id }).execute();
      if (!updated.affected) throw new UnauthorizedException({ message: 'This session has been revoked.', errorCode: 'SESSION_REVOKED' });
      const session = await this.sessionRepository.findOneByOrFail({ id: existing.id });
      if (session.revokedAt) throw new UnauthorizedException({ message: 'This session has been revoked.', errorCode: 'SESSION_REVOKED' });
      return { session, isNewSession: false };
    }

    const created = this.sessionRepository.create({
      userId: params.userId,
      tokenIat: params.tokenIat,
      tokenExp: params.tokenExp,
      keycloakSessionId: params.keycloakSessionId ?? null,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      lastSeenAt: now,
      expiresAt,
    });

    return { session: await this.sessionRepository.save(created), isNewSession: true };
  }

  async getActiveSessions(userId: string): Promise<UserSessionEntity[]> {
    return this.sessionRepository.find({
      where: {
        userId,
        revokedAt: IsNull(),
      },
      order: {
        lastSeenAt: 'DESC',
      },
    });
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const session = await this.sessionRepository.findOne({
      where: {
        id: sessionId,
        userId,
        revokedAt: IsNull(),
      },
    });

    if (!session) {
      throw new NotFoundException({
        message: 'Session not found.',
        errorCode: 'SESSION_NOT_FOUND',
        suggestedAction: 'Refresh your session list and retry.',
      });
    }

    session.revokedAt = new Date();
    await this.sessionRepository.save(session);
  }

  async getActiveSessionsForAdmin(userId: string): Promise<UserSessionEntity[]> {
    return this.getActiveSessions(userId);
  }

  async revokeUserSessionForAdmin(userId: string, sessionId: string): Promise<UserSessionEntity> {
    const session = await this.sessionRepository.findOne({
      where: {
        id: sessionId,
        userId,
        revokedAt: IsNull(),
      },
    });

    if (!session) {
      throw new NotFoundException({
        message: 'Session not found.',
        errorCode: 'SESSION_NOT_FOUND',
        suggestedAction: 'Refresh the user session list and retry.',
      });
    }

    session.revokedAt = new Date();
    return this.sessionRepository.save(session);
  }

  async revokeAllUserSessionsForAdmin(userId: string): Promise<{ revoked: number }> {
    const result = await this.sessionRepository.update(
      {
        userId,
        revokedAt: IsNull(),
      },
      {
        revokedAt: new Date(),
      },
    );
    return { revoked: result.affected ?? 0 };
  }

  async revokeAllUserSessions(userId: string): Promise<{ revoked: number }> {
    const result = await this.sessionRepository.update(
      {
        userId,
        revokedAt: IsNull(),
      },
      {
        revokedAt: new Date(),
      },
    );
    return { revoked: result.affected ?? 0 };
  }

  @Cron('0 * * * *')
  async revokeExpiredSessions(): Promise<void> {
    const now = new Date();
    await this.sessionRepository.update(
      {
        revokedAt: IsNull(),
        expiresAt: LessThan(now),
      },
      {
        revokedAt: now,
      },
    );
  }
}
