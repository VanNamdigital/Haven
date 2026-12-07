import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  DataSource,
  EntityManager,
  FindOptionsWhere,
  MoreThanOrEqual,
  LessThanOrEqual,
  IsNull,
  Repository,
} from 'typeorm';
import { stringify } from 'csv-stringify/sync';
import { AuditLogEntity } from '@entities/audit-log.entity';
import type { AuditSink } from '@platform/ports';
import { AuditQueryDto } from './audit-query.dto';
import { auditHash } from './audit-hash';

@Injectable()
export class AuditService implements AuditSink {
  constructor(
    @InjectRepository(AuditLogEntity)
    private readonly auditRepository: Repository<AuditLogEntity>,
    private readonly dataSource: DataSource,
  ) {}

  private hashWorkspaceId(workspaceId: string): number {
    let hash = 0x4c4f4745;
    for (let i = 0; i < workspaceId.length; i++) {
      hash = ((hash << 5) - hash + workspaceId.charCodeAt(i)) | 0;
    }
    return hash;
  }

  async log(
    event: {
      workspaceId: string | null;
      userId: string | null;
      action: string;
      resourceType: string;
      resourceId: string;
      ipAddress?: string | null;
      userAgent?: string | null;
      details?: Record<string, unknown>;
    },
    manager?: EntityManager,
  ): Promise<void> {
    const lockKey = event.workspaceId ? this.hashWorkspaceId(event.workspaceId) : 0x4c4f4745;
    if (manager) {
      await manager.query('SELECT pg_advisory_xact_lock($1)', [lockKey]);
      await this.writeEntry(event, manager.getRepository(AuditLogEntity));
      return;
    }

    await this.dataSource.transaction(async (transactionManager) => {
      await transactionManager.query('SELECT pg_advisory_xact_lock($1)', [lockKey]);
      await this.writeEntry(event, transactionManager.getRepository(AuditLogEntity));
    });
  }

  private queryWhere(params: AuditQueryDto): FindOptionsWhere<AuditLogEntity> {
    const where: FindOptionsWhere<AuditLogEntity> = {};

    if (params.workspaceId) {
      where.workspaceId = params.workspaceId;
    }
    if (params.userId) {
      where.userId = params.userId;
    }
    if (params.action) {
      where.action = params.action;
    }
    if (params.resourceId) {
      where.resourceId = params.resourceId;
    }

    if (params.from && params.to) {
      where.createdAt = Between(new Date(params.from), new Date(params.to));
    } else if (params.from) {
      where.createdAt = MoreThanOrEqual(new Date(params.from));
    } else if (params.to) {
      where.createdAt = LessThanOrEqual(new Date(params.to));
    }
    return where;
  }

  async query(params: AuditQueryDto): Promise<{ total: number; items: AuditLogEntity[] }> {
    const where = this.queryWhere(params);

    const maxLimit = 1000;
    const requestedLimit = Number(params.limit ?? 100);
    const take = Math.min(
      Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 100, 1),
      maxLimit,
    );

    const [items, total] = await this.auditRepository.findAndCount({
      where,
      take,
      skip: params.offset ?? 0,
      order: {
        chainSequence: 'DESC',
      },
    });

    return { total, items };
  }

  async export(params: AuditQueryDto): Promise<string> {
    const { items } = await this.exportEntries(params);

    return stringify(
      items.map((item) => ({
        id: item.id,
        createdAt: item.createdAt.toISOString(),
        workspaceId: item.workspaceId ?? '',
        userId: item.userId ?? '',
        action: item.action,
        resourceType: item.resourceType,
        resourceId: item.resourceId,
        ipAddress: item.ipAddress ?? '',
        userAgent: item.userAgent ?? '',
        details: JSON.stringify(item.details),
      })),
      {
        header: true,
        escape_formulas: true,
      },
    );
  }

  async exportEntries(params: AuditQueryDto): Promise<{ total: number; items: AuditLogEntity[] }> {
    // Separate export bound from the list endpoint's 1,000-row pagination cap.
    // A repeatable-read snapshot prevents concurrent inserts from moving pages.
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const repository = manager.getRepository(AuditLogEntity);
      const requested = Number(params.limit ?? 100000);
      const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 100000, 1), 100000);
      const where = this.queryWhere(params);
      const total = await repository.count({ where });
      const items: AuditLogEntity[] = [];
      while (items.length < limit) {
        const page = await repository.find({ where, take: Math.min(1000, limit - items.length),
          skip: (params.offset ?? 0) + items.length, order: { chainSequence: 'DESC' } });
        items.push(...page);
        if (page.length < Math.min(1000, limit - (items.length - page.length))) break;
      }
      return { total, items };
    });
  }

  async verifyChain(): Promise<{ valid: boolean; checked: number; firstInvalidId: string | null }> {
    const items = await this.auditRepository.find({
      order: { chainSequence: 'ASC' },
    });

    const previousHashes = new Map<string, string | null>();
    for (const [index, item] of items.entries()) {
      const chainKey = item.workspaceId ?? '__global__';
      const previousHash = previousHashes.get(chainKey) ?? null;
      if (item.prevHash !== previousHash) {
        return { valid: false, checked: index, firstInvalidId: item.id };
      }

      const expected = auditHash({
        prevHash: item.prevHash,
        workspaceId: item.workspaceId,
        userId: item.userId,
        action: item.action,
        resourceType: item.resourceType,
        resourceId: item.resourceId,
        details: item.details ?? {},
        timestamp: item.createdAt.toISOString(),
        ipAddress: item.ipAddress,
        userAgent: item.userAgent,
      }, item.hashVersion ?? 1);
      if (item.currHash !== expected) {
        return { valid: false, checked: index, firstInvalidId: item.id };
      }
      previousHashes.set(chainKey, item.currHash);
    }

    return { valid: true, checked: items.length, firstInvalidId: null };
  }

  private async writeEntry(
    event: {
      workspaceId: string | null;
      userId: string | null;
      action: string;
      resourceType: string;
      resourceId: string;
      ipAddress?: string | null;
      userAgent?: string | null;
      details?: Record<string, unknown>;
    },
    repository: Repository<AuditLogEntity>,
  ): Promise<void> {
    const where = { workspaceId: event.workspaceId ?? IsNull() };
    const prev = await repository.findOne({
      where,
      order: { chainSequence: 'DESC' },
    });

    const prevHash = prev?.currHash ?? null;
    const timestamp = new Date();
    const payload = {
      prevHash,
      workspaceId: event.workspaceId,
      userId: event.userId,
      action: event.action,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      details: event.details ?? {},
      timestamp: timestamp.toISOString(),
      ipAddress: event.ipAddress,
      userAgent: event.userAgent,
    };

    const currHash = auditHash(payload, 2);

    const entry = repository.create({
      workspaceId: event.workspaceId,
      userId: event.userId,
      action: event.action,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      ipAddress: event.ipAddress ?? null,
      userAgent: event.userAgent ?? null,
      details: event.details ?? {},
      prevHash,
      currHash,
      hashVersion: 2,
      createdAt: timestamp,
    });

    await repository.save(entry);
  }
}
