import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, FindOptionsWhere, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';
import { Permission } from '@common/decorators/permissions.decorator';
import { PaginatedResult, resolvePagination } from '@common/dto/pagination-query.dto';
import {
  FileEntity,
  FileVersionEntity,
  ModelObjectSetEntity,
  ModelProgressEventEntity,
  ModelProgressSnapshotEntity,
  ModelProgressStatus,
  ShareResourceType,
} from '@entities/index';
import { AuditService } from '@modules/audit/audit.service';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import {
  CreateModelObjectSetDto,
  CreateModelProgressEventDto,
  GenerateModelProgressSnapshotDto,
  ModelProgressQueryDto,
} from './dto-model-progress';

type Actor = { id: string };

@Injectable()
export class ModelProgressService {
  constructor(
    @InjectRepository(ModelObjectSetEntity)
    private readonly objectSetRepository: Repository<ModelObjectSetEntity>,
    @InjectRepository(ModelProgressEventEntity)
    private readonly eventRepository: Repository<ModelProgressEventEntity>,
    @InjectRepository(ModelProgressSnapshotEntity)
    private readonly snapshotRepository: Repository<ModelProgressSnapshotEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FileVersionEntity)
    private readonly fileVersionRepository: Repository<FileVersionEntity>,
    private readonly workspaceAccessService: WorkspaceAccessService,
    private readonly auditService: AuditService,
  ) {}

  async listObjectSets(
    actor: Actor,
    query: ModelProgressQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    await this.assertModelAccess(actor, query.workspaceId, query.fileId, query.fileVersionId, [
      Permission.VIEW,
    ]);
    const { page, limit, skip } = resolvePagination(query);
    const where: FindOptionsWhere<ModelObjectSetEntity> = {
      workspaceId: query.workspaceId,
      fileId: query.fileId,
    };
    if (query.fileVersionId) where.fileVersionId = query.fileVersionId;

    const [items, total] = await this.objectSetRepository.findAndCount({
      where,
      order: { updatedAt: 'DESC' },
      skip,
      take: limit,
    });
    return {
      items: items.map((item) => this.serializeObjectSet(item)),
      total,
      page,
      limit,
    };
  }

  async createObjectSet(
    actor: Actor,
    body: CreateModelObjectSetDto,
  ): Promise<Record<string, unknown>> {
    await this.assertModelAccess(actor, body.workspaceId, body.fileId, body.fileVersionId, [
      Permission.TASK_MANAGE,
    ]);
    const objectIds = [...new Set(body.objectIds.map((id) => id.trim()).filter(Boolean))];
    if (objectIds.length === 0) {
      throw new BadRequestException({
        message: 'Object set requires at least one object id.',
        errorCode: 'MODEL_OBJECT_SET_EMPTY',
      });
    }

    const objectSet = await this.objectSetRepository.save(
      this.objectSetRepository.create({
        workspaceId: body.workspaceId,
        fileId: body.fileId,
        fileVersionId: body.fileVersionId ?? null,
        name: body.name.trim(),
        description: body.description?.trim() ?? '',
        objectIds,
        filterJson: body.filterJson ?? {},
        createdBy: actor.id,
      }),
    );
    await this.auditService.log({
      workspaceId: objectSet.workspaceId,
      userId: actor.id,
      action: 'model_progress.object_set.create',
      resourceType: 'model_object_set',
      resourceId: objectSet.id,
      details: {
        fileId: objectSet.fileId,
        fileVersionId: objectSet.fileVersionId,
        objectCount: objectSet.objectIds.length,
      },
    });
    return this.serializeObjectSet(objectSet);
  }

  async listEvents(
    actor: Actor,
    query: ModelProgressQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    await this.assertModelAccess(actor, query.workspaceId, query.fileId, query.fileVersionId, [
      Permission.VIEW,
    ]);
    const { page, limit, skip } = resolvePagination(query);
    const where: FindOptionsWhere<ModelProgressEventEntity> = {
      workspaceId: query.workspaceId,
      fileId: query.fileId,
    };
    if (query.fileVersionId) where.fileVersionId = query.fileVersionId;
    if (query.from && query.to) {
      where.effectiveDate = Between(new Date(query.from), new Date(query.to));
    } else if (query.from) {
      where.effectiveDate = MoreThanOrEqual(new Date(query.from));
    } else if (query.to) {
      where.effectiveDate = LessThanOrEqual(new Date(query.to));
    }

    const [items, total] = await this.eventRepository.findAndCount({
      where,
      relations: { objectSet: true },
      order: { effectiveDate: 'ASC', createdAt: 'ASC' },
      skip,
      take: limit,
    });
    return {
      items: items.map((item) => this.serializeEvent(item)),
      total,
      page,
      limit,
    };
  }

  async createEvent(
    actor: Actor,
    body: CreateModelProgressEventDto,
  ): Promise<Record<string, unknown>> {
    await this.assertModelAccess(actor, body.workspaceId, body.fileId, body.fileVersionId, [
      Permission.TASK_MANAGE,
    ]);
    const objectSet = await this.objectSetRepository.findOne({
      where: { id: body.objectSetId },
    });
    if (!objectSet) {
      throw new NotFoundException({
        message: 'Model object set not found.',
        errorCode: 'MODEL_OBJECT_SET_NOT_FOUND',
      });
    }
    if (
      objectSet.workspaceId !== body.workspaceId ||
      objectSet.fileId !== body.fileId ||
      (body.fileVersionId && objectSet.fileVersionId && objectSet.fileVersionId !== body.fileVersionId)
    ) {
      throw new ForbiddenException({
        message: 'Progress event object set belongs to another model scope.',
        errorCode: 'MODEL_PROGRESS_SCOPE_MISMATCH',
      });
    }

    const event = await this.eventRepository.save(
      this.eventRepository.create({
        workspaceId: body.workspaceId,
        fileId: body.fileId,
        fileVersionId: body.fileVersionId ?? objectSet.fileVersionId ?? null,
        objectSetId: objectSet.id,
        status: body.status,
        effectiveDate: body.effectiveDate ? new Date(body.effectiveDate) : new Date(),
        plannedStart: body.plannedStart ? new Date(body.plannedStart) : null,
        plannedEnd: body.plannedEnd ? new Date(body.plannedEnd) : null,
        actualStart: body.actualStart ? new Date(body.actualStart) : null,
        actualEnd: body.actualEnd ? new Date(body.actualEnd) : null,
        percentComplete:
          body.percentComplete === undefined ? null : body.percentComplete.toFixed(2),
        weight: (body.weight ?? 1).toFixed(2),
        note: body.note?.trim() ?? '',
        createdBy: actor.id,
      }),
    );
    await this.auditService.log({
      workspaceId: event.workspaceId,
      userId: actor.id,
      action: 'model_progress.event.create',
      resourceType: 'model_progress_event',
      resourceId: event.id,
      details: {
        fileId: event.fileId,
        fileVersionId: event.fileVersionId,
        objectSetId: event.objectSetId,
        status: event.status,
        effectiveDate: event.effectiveDate.toISOString(),
      },
    });
    return this.serializeEvent({ ...event, objectSet });
  }

  async listSnapshots(
    actor: Actor,
    query: ModelProgressQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    await this.assertModelAccess(actor, query.workspaceId, query.fileId, query.fileVersionId, [
      Permission.VIEW,
    ]);
    const { page, limit, skip } = resolvePagination(query);
    const where: FindOptionsWhere<ModelProgressSnapshotEntity> = {
      workspaceId: query.workspaceId,
      fileId: query.fileId,
    };
    if (query.fileVersionId) where.fileVersionId = query.fileVersionId;

    const [items, total] = await this.snapshotRepository.findAndCount({
      where,
      order: { snapshotDate: 'ASC', createdAt: 'ASC' },
      skip,
      take: limit,
    });
    return {
      items: items.map((item) => this.serializeSnapshot(item)),
      total,
      page,
      limit,
    };
  }

  async generateSnapshot(
    actor: Actor,
    body: GenerateModelProgressSnapshotDto,
  ): Promise<Record<string, unknown>> {
    await this.assertModelAccess(actor, body.workspaceId, body.fileId, body.fileVersionId, [
      Permission.TASK_MANAGE,
    ]);
    const snapshotDate = new Date(body.snapshotDate);
    const objectSets = await this.objectSetRepository.find({
      where: {
        workspaceId: body.workspaceId,
        fileId: body.fileId,
        ...(body.fileVersionId ? { fileVersionId: body.fileVersionId } : {}),
      },
    });
    const events = await this.eventRepository.find({
      where: {
        workspaceId: body.workspaceId,
        fileId: body.fileId,
        ...(body.fileVersionId ? { fileVersionId: body.fileVersionId } : {}),
        effectiveDate: LessThanOrEqual(snapshotDate),
      },
      order: { effectiveDate: 'ASC', createdAt: 'ASC' },
    });
    const latestBySet = new Map<string, ModelProgressEventEntity>();
    for (const event of events) {
      latestBySet.set(event.objectSetId, event);
    }

    const statusCounts: Record<string, number> = {};
    let objectCount = 0;
    let completedCount = 0;
    for (const objectSet of objectSets) {
      const count = objectSet.objectIds.length;
      objectCount += count;
      const status = latestBySet.get(objectSet.id)?.status ?? ModelProgressStatus.PLANNED;
      statusCounts[status] = (statusCounts[status] ?? 0) + count;
      if (status === ModelProgressStatus.COMPLETED) completedCount += count;
    }
    const completedPercent =
      objectCount > 0 ? Number(((completedCount / objectCount) * 100).toFixed(2)) : 0;

    const snapshot = await this.snapshotRepository.save(
      this.snapshotRepository.create({
        workspaceId: body.workspaceId,
        fileId: body.fileId,
        fileVersionId: body.fileVersionId ?? null,
        snapshotDate,
        completedPercent: completedPercent.toFixed(2),
        objectCount,
        statusCountsJson: statusCounts,
        generatedBy: actor.id,
      }),
    );
    await this.auditService.log({
      workspaceId: snapshot.workspaceId,
      userId: actor.id,
      action: 'model_progress.snapshot.generate',
      resourceType: 'model_progress_snapshot',
      resourceId: snapshot.id,
      details: {
        fileId: snapshot.fileId,
        fileVersionId: snapshot.fileVersionId,
        snapshotDate: snapshot.snapshotDate.toISOString(),
        completedPercent,
      },
    });
    return this.serializeSnapshot(snapshot);
  }

  async timeline(actor: Actor, query: ModelProgressQueryDto): Promise<Record<string, unknown>> {
    const [objectSets, events, snapshots] = await Promise.all([
      this.listObjectSets(actor, { ...query, limit: query.limit ?? 500 }),
      this.listEvents(actor, { ...query, limit: query.limit ?? 1000 }),
      this.listSnapshots(actor, { ...query, limit: query.limit ?? 500 }),
    ]);
    return {
      objectSets: objectSets.items,
      events: events.items,
      snapshots: snapshots.items,
    };
  }

  private async assertModelAccess(
    actor: Actor,
    workspaceId: string,
    fileId: string,
    fileVersionId: string | undefined,
    permissions: Permission[],
  ): Promise<void> {
    if (!workspaceId || !fileId) {
      throw new BadRequestException({
        message: 'workspaceId and fileId are required.',
        errorCode: 'MODEL_PROGRESS_SCOPE_REQUIRED',
      });
    }
    const file = await this.fileRepository.findOne({ where: { id: fileId, isDeleted: false } });
    if (!file) {
      throw new NotFoundException({ message: 'File not found.', errorCode: 'FILE_NOT_FOUND' });
    }
    if (file.workspaceId !== workspaceId) {
      throw new ForbiddenException({
        message: 'Model belongs to another workspace.',
        errorCode: 'MODEL_PROGRESS_FILE_WORKSPACE_MISMATCH',
      });
    }
    if (fileVersionId) {
      const version = await this.fileVersionRepository.findOne({ where: { id: fileVersionId } });
      if (!version || version.fileId !== fileId) {
        throw new NotFoundException({
          message: 'File version not found for model progress scope.',
          errorCode: 'MODEL_PROGRESS_VERSION_NOT_FOUND',
        });
      }
    }
    const allowed = await this.workspaceAccessService.hasEffectivePermissions(
      actor.id,
      workspaceId,
      permissions,
      { type: ShareResourceType.FILE, id: fileId },
    );
    if (!allowed) {
      throw new ForbiddenException({
        message: 'You do not have permission for this model progress action.',
        errorCode: 'MODEL_PROGRESS_PERMISSION_DENIED',
      });
    }
  }

  private serializeObjectSet(objectSet: ModelObjectSetEntity): Record<string, unknown> {
    return {
      id: objectSet.id,
      workspaceId: objectSet.workspaceId,
      fileId: objectSet.fileId,
      fileVersionId: objectSet.fileVersionId,
      name: objectSet.name,
      description: objectSet.description,
      objectIds: objectSet.objectIds,
      objectCount: objectSet.objectIds.length,
      filterJson: objectSet.filterJson,
      createdBy: objectSet.createdBy,
      createdAt: objectSet.createdAt.toISOString(),
      updatedAt: objectSet.updatedAt.toISOString(),
    };
  }

  private serializeEvent(
    event: ModelProgressEventEntity & { objectSet?: ModelObjectSetEntity },
  ): Record<string, unknown> {
    return {
      id: event.id,
      workspaceId: event.workspaceId,
      fileId: event.fileId,
      fileVersionId: event.fileVersionId,
      objectSetId: event.objectSetId,
      objectSetName: event.objectSet?.name ?? null,
      objectIds: event.objectSet?.objectIds ?? [],
      status: event.status,
      effectiveDate: event.effectiveDate.toISOString(),
      plannedStart: event.plannedStart?.toISOString() ?? null,
      plannedEnd: event.plannedEnd?.toISOString() ?? null,
      actualStart: event.actualStart?.toISOString() ?? null,
      actualEnd: event.actualEnd?.toISOString() ?? null,
      percentComplete: event.percentComplete ? Number(event.percentComplete) : null,
      weight: Number(event.weight),
      note: event.note,
      createdBy: event.createdBy,
      createdAt: event.createdAt.toISOString(),
    };
  }

  private serializeSnapshot(snapshot: ModelProgressSnapshotEntity): Record<string, unknown> {
    return {
      id: snapshot.id,
      workspaceId: snapshot.workspaceId,
      fileId: snapshot.fileId,
      fileVersionId: snapshot.fileVersionId,
      snapshotDate: snapshot.snapshotDate.toISOString(),
      completedPercent: Number(snapshot.completedPercent),
      objectCount: snapshot.objectCount,
      statusCounts: snapshot.statusCountsJson,
      generatedBy: snapshot.generatedBy,
      createdAt: snapshot.createdAt.toISOString(),
    };
  }
}
