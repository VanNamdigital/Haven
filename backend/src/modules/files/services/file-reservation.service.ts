import { chargedVersionBytes } from '../version-storage-accounting';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, LessThan, MoreThan, Repository } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import { FileVersionEntity, StorageReservationEntity, StorageReservationStatus, UserEntity, WorkspaceEntity } from '@entities/index';
import { StoragePoolsService } from '@modules/storage-pools/storage-pools.service';
import { Inject } from '@nestjs/common';
import { OBJECT_STORAGE_PORT, ObjectStoragePort, AUDIT_SINK, AuditSink } from '@platform/ports';

@Injectable()
export class FileReservationService {
  constructor(
    @InjectRepository(StorageReservationEntity)
    private readonly reservationRepository: Repository<StorageReservationEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    private readonly storagePoolsService: StoragePoolsService,
    @Inject(OBJECT_STORAGE_PORT) private readonly storageService: ObjectStoragePort,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
  ) {}

  activeReservationStatuses(): StorageReservationStatus[] {
      return [StorageReservationStatus.RESERVED, StorageReservationStatus.PENDING_SCAN];
    }
  
  async getWorkspaceReservedBytes(workspaceId: string): Promise<number> {
      const raw = await this.reservationRepository
        .createQueryBuilder('reservation')
        .select('COALESCE(SUM(reservation.size_bytes), 0)', 'reserved')
        .where('reservation.workspace_id = :workspaceId', { workspaceId })
        .andWhere('reservation.status IN (:...statuses)', {
          statuses: this.activeReservationStatuses(),
        })
        .andWhere('(reservation.status = :pendingScan OR reservation.expires_at > now())', {
          pendingScan: StorageReservationStatus.PENDING_SCAN,
        })
        .getRawOne<{ reserved: string }>();
      return Number(raw?.reserved ?? 0);
    }
  
  async getTeamReservedBytes(teamId: string): Promise<number> {
      const raw = await this.reservationRepository
        .createQueryBuilder('reservation')
        .select('COALESCE(SUM(reservation.size_bytes), 0)', 'reserved')
        .where('reservation.team_id = :teamId', { teamId })
        .andWhere('reservation.status IN (:...statuses)', {
          statuses: this.activeReservationStatuses(),
        })
        .andWhere('(reservation.status = :pendingScan OR reservation.expires_at > now())', {
          pendingScan: StorageReservationStatus.PENDING_SCAN,
        })
        .getRawOne<{ reserved: string }>();
      return Number(raw?.reserved ?? 0);
    }
  
  async enforceWorkspaceQuotaLimit(
      workspace: WorkspaceEntity,
      incomingBytes: number,
    ): Promise<void> {
      if (!workspace.quotaLimitBytes) {
        return;
      }
      const used = Number(workspace.storageUsedBytes);
      const reserved = await this.getWorkspaceReservedBytes(workspace.id);
      const quota = Number(workspace.quotaLimitBytes);
  
      if (used + reserved + incomingBytes > quota) {
        throw new BadRequestException({
          message: 'Workspace quota limit exceeded.',
          errorCode: 'WORKSPACE_QUOTA_LIMIT_EXCEEDED',
          suggestedAction:
            'Delete workspace files, empty workspace trash, or raise this workspace quota limit.',
        });
      }
    }
  
  async enforceUserAndTeamQuota(userId: string, incomingBytes: number): Promise<void> {
      const user = await this.userRepository.findOne({ where: { id: userId } });
      if (!user) {
        throw new NotFoundException({
          message: 'User not found for quota check.',
          errorCode: 'USER_NOT_FOUND',
          suggestedAction: 'Re-authenticate and retry.',
        });
      }
  
      if (user.teamId && user.teamQuotaBytes) {
        const raw = await this.userRepository
          .createQueryBuilder('user')
          .select('COALESCE(SUM(user.storage_used_bytes), 0)', 'used')
          .where('user.team_id = :teamId', { teamId: user.teamId })
          .getRawOne<{ used: string }>();
        const teamReserved = await this.getTeamReservedBytes(user.teamId);
        if (Number(raw?.used ?? 0) + teamReserved + incomingBytes > Number(user.teamQuotaBytes)) {
          throw new BadRequestException({
            message: 'Team storage quota exceeded.',
            errorCode: 'TEAM_STORAGE_QUOTA_EXCEEDED',
            suggestedAction: 'Free team storage or request a team quota increase.',
          });
        }
      }
    }
  
  async reserveUploadQuota(input: {
      actorId: string;
      workspace: WorkspaceEntity;
      objectKey: string;
      sizeBytes: number;
      expiresInSeconds: number;
    }): Promise<StorageReservationEntity> {
      const user = await this.userRepository.findOne({ where: { id: input.actorId } });
      if (!user) {
        throw new NotFoundException({
          message: 'User not found for quota reservation.',
          errorCode: 'USER_NOT_FOUND',
          suggestedAction: 'Re-authenticate and retry.',
        });
      }
  
      if (!Number.isSafeInteger(input.sizeBytes) || input.sizeBytes <= 0) throw new BadRequestException('Upload size must be a positive safe integer.');
      return this.reservationRepository.manager.transaction(async manager => {
        // Promotion updates workspace before pool; reservation locks use that order.
        const scopes = [`pool:${input.workspace.createdBy}`, `workspace:${input.workspace.id}`, ...(user.teamId ? [`team:${user.teamId}`] : [])].sort();
        for (const scope of scopes) await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`upload-quota:${scope}`]);
        const workspace = await manager.getRepository(WorkspaceEntity).findOne({ where: { id: input.workspace.id }, lock: { mode: 'pessimistic_write' } });
        if (!workspace || workspace.createdBy !== input.workspace.createdBy) throw new NotFoundException('Upload workspace is unavailable.');
        const existingPool = await this.storagePoolsService.getOrCreatePersonalPool(workspace.createdBy, manager);
        const [pool] = await manager.query('SELECT used_bytes,quota_bytes FROM storage_pools WHERE id=$1 FOR UPDATE', [existingPool.id]);
        const [reserved] = await manager.query(`SELECT
          COALESCE(SUM(size_bytes) FILTER (WHERE workspace_id=$1),0)::text AS workspace,
          COALESCE(SUM(size_bytes) FILTER (WHERE pool_owner_user_id=$2 OR (pool_owner_user_id IS NULL AND user_id=$2)),0)::text AS pool,
          COALESCE(SUM(size_bytes) FILTER (WHERE team_id=$3),0)::text AS team
          FROM storage_reservations WHERE released_at IS NULL AND (status=$4 OR (status=$5 AND expires_at>now()))`,
          [workspace.id, workspace.createdBy, user.teamId, StorageReservationStatus.PENDING_SCAN, StorageReservationStatus.RESERVED]);
        const incoming = BigInt(input.sizeBytes);
        const check = (used: string, pending: string, limit: string, errorCode: string) => {
          if (BigInt(used) + BigInt(pending) + incoming > BigInt(limit)) throw new BadRequestException({ errorCode, message: 'Storage quota exceeded.', suggestedAction: 'Free storage or request a quota increase.' });
        };
        check(pool.used_bytes, reserved.pool, pool.quota_bytes, 'STORAGE_POOL_QUOTA_EXCEEDED');
        if (workspace.quotaLimitBytes) check(workspace.storageUsedBytes, reserved.workspace, workspace.quotaLimitBytes, 'WORKSPACE_QUOTA_LIMIT_EXCEEDED');
        if (user.teamId && user.teamQuotaBytes) {
          const [team] = await manager.query('SELECT COALESCE(SUM(storage_used_bytes),0)::text AS used FROM users WHERE team_id=$1', [user.teamId]);
          check(team.used, reserved.team, user.teamQuotaBytes, 'TEAM_STORAGE_QUOTA_EXCEEDED');
        }
        const repository = manager.getRepository(StorageReservationEntity);
        return repository.save(repository.create({
          workspaceId: input.workspace.id,
          userId: input.actorId,
          poolOwnerUserId: input.workspace.createdBy,
          teamId: user.teamId ?? null,
          objectKey: input.objectKey,
          sizeBytes: String(input.sizeBytes),
          status: StorageReservationStatus.RESERVED,
          expiresAt: new Date(Date.now() + input.expiresInSeconds * 1000),
        }));
      });
    }
  
  async assertUploadWritable(input: { objectKey: string; workspaceId: string; actorId: string }): Promise<void> {
    const reservation = await this.reservationRepository.findOne({ where: { objectKey: input.objectKey } });
    if (
      !reservation ||
      reservation.workspaceId !== input.workspaceId ||
      reservation.userId !== input.actorId ||
      reservation.status !== StorageReservationStatus.RESERVED ||
      reservation.releasedAt ||
      reservation.expiresAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException({
        message: 'Upload is no longer writable.',
        errorCode: 'UPLOAD_NOT_WRITABLE',
        suggestedAction: 'Restart the upload and submit it before its reservation expires.',
      });
    }
  }

  async sealUploadForVerification(input: { objectKey: string; workspaceId: string; actorId: string }): Promise<void> {
    const result = await this.reservationRepository.update(
      {
        objectKey: input.objectKey,
        workspaceId: input.workspaceId,
        userId: input.actorId,
        status: StorageReservationStatus.RESERVED,
        releasedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      { status: StorageReservationStatus.PENDING_SCAN },
    );
    if (!result.affected) {
      throw new BadRequestException({
        message: 'Upload reservation cannot be sealed for verification.',
        errorCode: 'UPLOAD_NOT_WRITABLE',
        suggestedAction: 'Restart the upload and complete it once.',
      });
    }
  }

  async attachReservationToPendingScan(input: {
      objectKey: string;
      fileId: string;
      versionId: string;
      actorId: string;
      sizeBytes: number;
      manager?: EntityManager;
    }): Promise<boolean> {
      return this.attachReservationToFile({
        ...input,
        status: StorageReservationStatus.PENDING_SCAN,
      });
    }
  
  async attachReservationToFile(input: {
      objectKey: string;
      fileId: string;
      versionId: string;
      actorId: string;
      sizeBytes: number;
      status: StorageReservationStatus;
      releasedAt?: Date;
      manager?: EntityManager;
    }): Promise<boolean> {
      const reservationRepository =
        input.manager?.getRepository(StorageReservationEntity) ?? this.reservationRepository;
      const reservation = await reservationRepository.findOne({
        where: { objectKey: input.objectKey },
      });
      if (!reservation) {
        return false;
      }
      if (
        reservation.userId !== input.actorId ||
        Number(reservation.sizeBytes) !== input.sizeBytes ||
        !this.activeReservationStatuses().includes(reservation.status)
      ) {
        throw new BadRequestException({
          message: 'Upload storage reservation does not match the completed upload.',
          errorCode: 'UPLOAD_RESERVATION_MISMATCH',
          suggestedAction: 'Restart the upload from the application.',
        });
      }
      reservation.fileId = input.fileId;
      reservation.versionId = input.versionId;
      reservation.status = input.status;
      if (input.releasedAt) {
        reservation.releasedAt = input.releasedAt;
      }
      await reservationRepository.save(reservation);
      return true;
    }
  
  async releaseUploadReservation(
      objectKey: string,
      status: StorageReservationStatus,
    ): Promise<void> {
      const reservation = await this.reservationRepository.findOne({ where: { objectKey } });
      if (!reservation || reservation.releasedAt) {
        return;
      }
      reservation.status = status;
      reservation.releasedAt = new Date();
      await this.reservationRepository.save(reservation);
    }
  
  async increaseUserStorageUsage(userId: string, bytes: number): Promise<void> {
      const user = await this.userRepository.findOne({ where: { id: userId } });
      if (!user) {
        return;
      }
  
      await this.storagePoolsService.increasePersonalUsage(userId, bytes);
    }
  
  async decreaseStorageUsageForPoolOwner(
      poolOwnerUserId: string,
      versions: FileVersionEntity[],
      manager?: EntityManager,
    ): Promise<void> {
      const releasedBytes = chargedVersionBytes(versions);
      await this.storagePoolsService.decreasePersonalUsage(poolOwnerUserId, releasedBytes, manager);
    }
  
  @Cron('*/10 * * * *')
    async releaseExpiredUploadReservations(): Promise<void> {
      const expired = await this.reservationRepository.find({
        where: {
          status: StorageReservationStatus.RESERVED,
          expiresAt: LessThan(new Date()),
        },
        take: 500,
      });
  
      const now = new Date();
      if (!expired.length) return;
      for (const reservation of expired) {
        reservation.status = StorageReservationStatus.EXPIRED;
        reservation.releasedAt = now;
      }
      await this.reservationRepository.update({ id: In(expired.map(item => item.id)), status: StorageReservationStatus.RESERVED, expiresAt: LessThan(now), releasedAt: IsNull() }, { status: StorageReservationStatus.EXPIRED, releasedAt: now });
  
      for (const reservation of expired) {
        const current = await this.reservationRepository.findOneBy({ id: reservation.id });
        if (current?.status !== StorageReservationStatus.EXPIRED) continue;
        await this.storageService.scheduleObjectCleanup('temp', reservation.objectKey);
        await this.auditService.log({
          workspaceId: reservation.workspaceId,
          userId: reservation.userId,
          action: 'quota.reservation.expire',
          resourceType: 'storage_reservation',
          resourceId: reservation.id,
          details: {
            objectKey: reservation.objectKey,
            sizeBytes: reservation.sizeBytes,
          },
        });
      }
    }
}
