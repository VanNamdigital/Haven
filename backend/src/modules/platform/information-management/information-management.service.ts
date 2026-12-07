import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { Permission } from '@common/decorators/permissions.decorator';
import { ShareResourceType } from '@entities/enums';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import {
  InformationDeliverableEntity,
  InformationHandoverEntity,
  InformationReleaseEntity,
  InformationRequirementEntity,
} from '@entities/information-management.entity';
import {
  AUDIT_SINK,
  type AuditSink,
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '@platform/ports';
import { FileVersionEntity } from '@entities/file-version.entity';
import { handoverArchive, type ArchiveEntry } from './handover-archive';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { PresetEngineResolver } from '../presets/preset-engine-resolver.service';
import { PresetBindingService } from '../presets/preset-binding.service';
import { FileEntity } from '@entities/file.entity';
import { AntivirusScanStatus } from '@entities/enums';
import { snapshotHash } from './information-snapshot';
import { assertProjectTeam } from './project-team-policy';
import {
  deliveryDashboard,
  validateAcceptance,
  validateDependencies,
} from './information-management.logic';

export type DeliverableInput = {
  code: string;
  title: string;
  taskTeam: string;
  contractPackage: string;
  requirementId?: string;
  responsibleUserId: string;
  milestone: string;
  plannedAt: string;
  dependencyIds: string[];
};

@Injectable()
export class InformationManagementService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: WorkspaceAccessService,
    private readonly resolver: PresetEngineResolver,
    @Inject(AUDIT_SINK) private readonly audit: AuditSink,
    @Optional() @Inject(OBJECT_STORAGE_PORT) private readonly storage?: ObjectStoragePort,
    @Optional() private readonly bindings?: PresetBindingService,
  ) {}

  private async authorize(
    workspaceId: string,
    actorId: string,
    permission: Permission,
    feature: 'deliveryPlanning' | 'handover' = 'deliveryPlanning',
  ) {
    if (!(await this.access.hasEffectivePermissions(actorId, workspaceId, [permission])))
      throw new ForbiddenException();
    const preset = await this.resolver.resolve(workspaceId);
    if (!preset.informationManagement?.enabled || !preset.informationManagement[feature])
      throw new BadRequestException({
        errorCode: 'INFORMATION_MANAGEMENT_DISABLED',
        message: 'Enable information management in the workspace preset.',
      });
    return preset;
  }
  private async member(manager: EntityManager, workspaceId: string, userId: string) {
    if (!(await manager.getRepository(WorkspaceMemberEntity).findOneBy({ workspaceId, userId })))
      throw new BadRequestException('Assigned user must be a workspace member.');
  }
  private async log(
    manager: EntityManager,
    workspaceId: string,
    actorId: string,
    action: string,
    resourceId: string,
    details: Record<string, unknown>,
  ) {
    await this.audit.log(
      {
        workspaceId,
        userId: actorId,
        action,
        resourceType: 'information_management',
        resourceId,
        details,
      },
      manager,
    );
  }
  async overview(workspaceId: string, actorId: string) {
    const preset = await this.authorize(workspaceId, actorId, Permission.VIEW);
    const manager = this.dataSource.manager;
    const [requirements, deliverables, packages, releaseRows] = await Promise.all([
      manager
        .getRepository(InformationRequirementEntity)
        .find({ where: { workspaceId }, order: { code: 'ASC' } }),
      manager
        .getRepository(InformationDeliverableEntity)
        .find({ where: { workspaceId }, order: { plannedAt: 'ASC' } }),
      manager
        .getRepository(InformationHandoverEntity)
        .find({ where: { workspaceId }, order: { createdAt: 'DESC' } }),
      manager
        .getRepository(InformationReleaseEntity)
        .find({ where: { workspaceId }, order: { createdAt: 'DESC' }, take: 1000 }),
    ]);
    const releases = (
      await Promise.all(
        releaseRows.map(async (release) =>
          (await this.access.hasEffectivePermissions(actorId, workspaceId, [Permission.VIEW], {
            type: ShareResourceType.FILE,
            id: release.fileId,
          }))
            ? {
                id: release.id,
                fileId: release.fileId,
                fileVersionId: release.fileVersionId,
                fileName: release.fileName,
                state: release.toState,
                createdAt: release.createdAt,
              }
            : null,
        ),
      )
    ).filter((row) => row !== null);
    const [plan, requirementsPermission, approve, share, edit] = await Promise.all(
      [
        Permission.TASK_MANAGE,
        Permission.WORKFLOW_MANAGE,
        Permission.APPROVE,
        Permission.SHARE,
        Permission.EDIT,
      ].map((permission) =>
        this.access.hasEffectivePermissions(actorId, workspaceId, [permission]),
      ),
    );
    // Full manifests contain file metadata; they are returned only after file-level checks.
    return {
      actorId,
      permissions: {
        plan,
        requirements: requirementsPermission,
        approve,
        share: share && Boolean(preset.informationManagement?.handover),
        edit,
      },
      requirements,
      deliverables: deliverables.map(({ submissionSnapshot, ...row }) => ({
        ...row,
        submissionHash: submissionSnapshot ? snapshotHash(submissionSnapshot) : null,
      })),
      packages: packages.map((row) => ({
        id: row.id,
        code: row.code,
        title: row.title,
        manifestHash: row.manifestHash,
        recipientIds: row.recipientIds,
        receipts: row.receipts,
        createdAt: row.createdAt,
      })),
      releases,
      dashboard: deliveryDashboard(deliverables),
    };
  }
  async requirement(
    workspaceId: string,
    actorId: string,
    input: {
      code: string;
      title: string;
      kind: InformationRequirementEntity['kind'];
      criteria: InformationRequirementEntity['criteria'];
    },
  ) {
    await this.authorize(workspaceId, actorId, Permission.WORKFLOW_MANAGE);
    if (new Set(input.criteria.map((item) => item.key)).size !== input.criteria.length)
      throw new BadRequestException('Criterion keys must be unique.');
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(InformationRequirementEntity);
      if (await repository.findOneBy({ workspaceId, code: input.code }))
        throw new BadRequestException('Requirement code already exists.');
      const saved = await repository.save(
        repository.create({ ...input, workspaceId, revision: 1, createdBy: actorId }),
      );
      await this.log(manager, workspaceId, actorId, 'information.requirement.create', saved.id, {
        code: saved.code,
        kind: saved.kind,
      });
      return saved;
    });
  }
  async plan(workspaceId: string, actorId: string, input: DeliverableInput) {
    const preset = await this.authorize(workspaceId, actorId, Permission.TASK_MANAGE);
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(InformationDeliverableEntity);
      if (await repository.findOneBy({ workspaceId, code: input.code }))
        throw new BadRequestException('Deliverable code already exists.');
      await this.member(manager, workspaceId, input.responsibleUserId);
      if (preset.informationManagement?.requireRegisteredTeams) await assertProjectTeam(manager, workspaceId, input.taskTeam, input.responsibleUserId);
      if (
        input.requirementId &&
        !(await manager
          .getRepository(InformationRequirementEntity)
          .findOneBy({ id: input.requirementId, workspaceId }))
      )
        throw new BadRequestException('Requirement not found in this workspace.');
      const id = randomUUID();
      validateDependencies(
        id,
        input.dependencyIds,
        await repository.find({ where: { workspaceId } }),
      );
      const saved = await repository.save(
        repository.create({
          ...input,
          id,
          workspaceId,
          requirementId: input.requirementId ?? null,
          plannedAt: new Date(input.plannedAt),
          baselineAt: new Date(input.plannedAt),
          status: 'PLANNED',
          releaseId: null,
          lockVersion: 1,
          submissionSnapshot: null,
          decision: null,
          history: [{ action: 'PLANNED', actorId, at: new Date().toISOString() }],
          createdBy: actorId,
        }),
      );
      await this.log(manager, workspaceId, actorId, 'information.deliverable.plan', saved.id, {
        code: saved.code,
      });
      return saved;
    });
  }
  private async locked(
    manager: EntityManager,
    workspaceId: string,
    id: string,
    expectedVersion: number,
  ) {
    const row = await manager
      .getRepository(InformationDeliverableEntity)
      .findOne({ where: { id, workspaceId }, lock: { mode: 'pessimistic_write' } });
    if (!row) throw new NotFoundException('Deliverable not found.');
    if (row.lockVersion !== expectedVersion)
      throw new BadRequestException({
        errorCode: 'DELIVERABLE_CHANGED',
        message: 'Refresh the delivery plan and retry.',
      });
    return row;
  }
  async reschedule(
    workspaceId: string,
    actorId: string,
    id: string,
    input: { expectedVersion: number; plannedAt: string; reason: string },
  ) {
    if (input.reason.trim().length < 3)
      throw new BadRequestException('A rescheduling reason is required.');
    await this.authorize(workspaceId, actorId, Permission.TASK_MANAGE);
    return this.dataSource.transaction(async (manager) => {
      const row = await this.locked(manager, workspaceId, id, input.expectedVersion);
      if (row.status === 'ACCEPTED')
        throw new BadRequestException('Accepted deliverables cannot be rescheduled.');
      row.history.push({
        action: 'RESCHEDULED',
        actorId,
        at: new Date().toISOString(),
        from: row.plannedAt,
        to: input.plannedAt,
        reason: input.reason,
      });
      row.plannedAt = new Date(input.plannedAt);
      row.lockVersion++;
      await this.log(manager, workspaceId, actorId, 'information.deliverable.reschedule', id, {
        reason: input.reason,
        baselineAt: row.baselineAt,
      });
      return manager.getRepository(InformationDeliverableEntity).save(row);
    });
  }
  async submit(
    workspaceId: string,
    actorId: string,
    id: string,
    input: { releaseId: string; expectedVersion: number },
  ) {
    const preset = await this.authorize(workspaceId, actorId, Permission.EDIT);
    return this.dataSource.transaction(async (manager) => {
      const row = await this.locked(manager, workspaceId, id, input.expectedVersion);
      if (row.responsibleUserId !== actorId)
        throw new ForbiddenException(
          'Only the assigned information author can submit this deliverable.',
        );
      if (!['PLANNED', 'REJECTED'].includes(row.status))
        throw new BadRequestException('Deliverable is already submitted or accepted.');
      const repository = manager.getRepository(InformationDeliverableEntity);
      const dependencies = row.dependencyIds.length
        ? await repository.findBy({ id: In(row.dependencyIds), workspaceId })
        : [];
      if (
        dependencies.length !== row.dependencyIds.length ||
        dependencies.some((item) => item.status !== 'ACCEPTED')
      )
        throw new BadRequestException('Accept all dependencies before submission.');
      const release = await manager
        .getRepository(InformationReleaseEntity)
        .findOneBy({ id: input.releaseId, workspaceId });
      if (!release || !preset.informationManagement!.releaseStates.includes(release.toState))
        throw new BadRequestException('Submission requires an information release.');
      if (
        !(await this.access.hasEffectivePermissions(actorId, workspaceId, [Permission.VIEW], {
          type: ShareResourceType.FILE,
          id: release.fileId,
        }))
      )
        throw new ForbiddenException();
      const metadata = release.snapshot.metadata as Record<string, unknown> | undefined;
      if (
        metadata?.task_team !== row.taskTeam ||
        metadata?.contract_package !== row.contractPackage
      )
        throw new BadRequestException(
          'Release task team and contract package must match the delivery plan.',
        );
      const requirement = row.requirementId
        ? await manager
            .getRepository(InformationRequirementEntity)
            .findOneBy({ id: row.requirementId, workspaceId })
        : null;
      row.submissionSnapshot = {
        release: { id: release.id, snapshotHash: release.snapshotHash, ...release.snapshot },
        requirement,
        submittedBy: actorId,
        submittedAt: new Date().toISOString(),
      };
      row.status = 'SUBMITTED';
      row.releaseId = release.id;
      row.decision = null;
      row.lockVersion++;
      row.history.push({
        action: 'SUBMITTED',
        actorId,
        releaseId: release.id,
        at: new Date().toISOString(),
        snapshotHash: snapshotHash(row.submissionSnapshot),
      });
      await this.log(manager, workspaceId, actorId, 'information.deliverable.submit', id, {
        releaseId: release.id,
      });
      return repository.save(row);
    });
  }
  async decide(
    workspaceId: string,
    actorId: string,
    id: string,
    input: {
      expectedVersion: number;
      decision: 'ACCEPTED' | 'REJECTED';
      comment: string;
      checks: Record<string, { passed: boolean; evidence?: string }>;
    },
  ) {
    if (input.comment.trim().length < 3)
      throw new BadRequestException('An acceptance or rejection comment is required.');
    await this.authorize(workspaceId, actorId, Permission.APPROVE);
    return this.dataSource.transaction(async (manager) => {
      const row = await this.locked(manager, workspaceId, id, input.expectedVersion);
      if (row.status !== 'SUBMITTED' || !row.submissionSnapshot)
        throw new BadRequestException('Deliverable is not awaiting acceptance.');
      if (row.responsibleUserId === actorId)
        throw new ForbiddenException('The information author cannot accept their own delivery.');
      const requirement = row.submissionSnapshot.requirement as InformationRequirementEntity | null;
      if (input.decision === 'ACCEPTED')
        validateAcceptance(requirement?.criteria ?? [], input.checks);
      row.status = input.decision;
      row.lockVersion++;
      row.decision = {
        ...input,
        actorId,
        at: new Date().toISOString(),
        submissionHash: snapshotHash(row.submissionSnapshot),
      };
      row.history.push({ action: input.decision, ...row.decision });
      await this.log(
        manager,
        workspaceId,
        actorId,
        'information.deliverable.decision',
        id,
        row.decision,
      );
      return manager.getRepository(InformationDeliverableEntity).save(row);
    });
  }
  async handover(
    workspaceId: string,
    actorId: string,
    input: { code: string; title: string; deliverableIds: string[]; recipientIds: string[] },
  ) {
    const preset = await this.authorize(workspaceId, actorId, Permission.SHARE, 'handover');
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(InformationHandoverEntity);
      if (await repository.findOneBy({ workspaceId, code: input.code }))
        throw new BadRequestException('Handover code already exists.');
      const rows = await manager
        .getRepository(InformationDeliverableEntity)
        .findBy({ workspaceId, id: In(input.deliverableIds) });
      if (
        !rows.length ||
        rows.length !== new Set(input.deliverableIds).size ||
        rows.some((row) => row.status !== 'ACCEPTED' || !row.releaseId)
      )
        throw new BadRequestException('Handover requires accepted deliverables.');
      const releases = await manager
        .getRepository(InformationReleaseEntity)
        .findBy({ workspaceId, id: In(rows.map((row) => row.releaseId!)) });
      if (
        releases.length !== new Set(rows.map((row) => row.releaseId)).size ||
        releases.some(
          (release) =>
            !preset.lifecycleStates.find((state) => state.key === release.toState)?.readOnly ||
            !preset.informationManagement!.releaseStates.includes(release.toState),
        )
      )
        throw new BadRequestException('Handover requires published, read-only releases.');
      if (
        releases.some(
          (release) =>
            typeof release.snapshot.checksum !== 'string' ||
            !/^[a-f0-9]{64}$/i.test(release.snapshot.checksum),
        )
      )
        throw new BadRequestException(
          'Handover requires SHA-256 checksums for every released binary.',
        );
      for (const userId of [...new Set([actorId, ...input.recipientIds])]) {
        await this.member(manager, workspaceId, userId);
        for (const release of releases)
          if (
            !(await this.access.hasEffectivePermissions(
              userId,
              workspaceId,
              [Permission.VIEW, Permission.DOWNLOAD],
              { type: ShareResourceType.FILE, id: release.fileId },
            ))
          )
            throw new ForbiddenException(
              'Every recipient requires access to all files in the handover.',
            );
      }
      const manifest = {
        format: 'information-handover',
        version: 1,
        workspaceId,
        code: input.code,
        title: input.title,
        createdAt: new Date().toISOString(),
        createdBy: actorId,
        presetBindingId: preset.bindingId,
        deliverables: rows.map((row) => ({
          id: row.id,
          code: row.code,
          taskTeam: row.taskTeam,
          contractPackage: row.contractPackage,
          milestone: row.milestone,
          submission: row.submissionSnapshot,
          acceptance: row.decision,
        })),
        files: releases.map((release) => ({
          releaseId: release.id,
          fileId: release.fileId,
          fileVersionId: release.fileVersionId,
          state: release.toState,
          snapshotHash: release.snapshotHash,
          snapshot: release.snapshot,
          approvalIds: release.approvalIds,
        })),
      };
      const saved = await repository.save(
        repository.create({
          workspaceId,
          code: input.code,
          title: input.title,
          recipientIds: [...new Set(input.recipientIds)],
          manifest,
          manifestHash: snapshotHash(manifest),
          receipts: [],
          createdBy: actorId,
        }),
      );
      await this.log(manager, workspaceId, actorId, 'information.handover.create', saved.id, {
        manifestHash: saved.manifestHash,
        deliverableIds: input.deliverableIds,
      });
      return saved;
    });
  }
  async getManifest(workspaceId: string, actorId: string, id: string) {
    await this.authorize(workspaceId, actorId, Permission.VIEW, 'handover');
    const row = await this.dataSource
      .getRepository(InformationHandoverEntity)
      .findOneBy({ id, workspaceId });
    if (!row) throw new NotFoundException('Handover not found.');
    const files = row.manifest.files as Array<{ fileId: string }>;
    for (const file of files)
      if (
        !(await this.access.hasEffectivePermissions(actorId, workspaceId, [Permission.VIEW], {
          type: ShareResourceType.FILE,
          id: file.fileId,
        }))
      )
        throw new ForbiddenException();
    return row;
  }
  async receipt(
    workspaceId: string,
    actorId: string,
    id: string,
    input: { manifestHash: string; decision: 'ACCEPTED' | 'REJECTED'; comment: string },
  ) {
    if (input.comment.trim().length < 3)
      throw new BadRequestException('A handover receipt comment is required.');
    await this.getManifest(workspaceId, actorId, id);
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(InformationHandoverEntity);
      const row = await repository.findOne({
        where: { id, workspaceId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row || !row.recipientIds.includes(actorId))
        throw new ForbiddenException('Only an assigned recipient can acknowledge handover.');
      if (row.manifestHash !== input.manifestHash)
        throw new BadRequestException('Manifest hash does not match this handover.');
      if (row.receipts.some((receipt) => receipt.actorId === actorId))
        throw new BadRequestException('This recipient already acknowledged the handover.');
      row.receipts.push({ ...input, actorId, at: new Date().toISOString() });
      await this.log(manager, workspaceId, actorId, 'information.handover.receipt', id, {
        ...input,
      });
      return repository.save(row);
    });
  }
  async archive(workspaceId: string, actorId: string, id: string) {
    const packageRow = await this.getManifest(workspaceId, actorId, id);
    if (!this.storage) throw new BadRequestException('Object storage is unavailable.');
    const binding = await this.bindings?.getActiveBinding(workspaceId);
    const watermarkRequired =
      binding &&
      this.bindings!.resolveSchemaSnapshot(binding).uiModules.some(
        (module) => module.key === 'watermark' && module.enabled,
      );
    const files = packageRow.manifest.files as Array<{
      fileId: string;
      fileVersionId: string;
      snapshot: { checksum?: string; fileName?: string };
    }>;
    const entries: ArchiveEntry[] = [];
    for (const file of files) {
      if (
        !(await this.access.hasEffectivePermissions(actorId, workspaceId, [Permission.DOWNLOAD], {
          type: ShareResourceType.FILE,
          id: file.fileId,
        }))
      )
        throw new ForbiddenException();
      const version = await this.dataSource
        .getRepository(FileVersionEntity)
        .findOneBy({ id: file.fileVersionId, fileId: file.fileId });
      const currentFile = await this.dataSource
        .getRepository(FileEntity)
        .findOneBy({ id: file.fileId, workspaceId, isDeleted: false });
      if (
        !currentFile ||
        currentFile.purgeRequestedAt ||
        currentFile.antivirusScanStatus !== AntivirusScanStatus.CLEAN
      )
        throw new ForbiddenException('A handover source is unavailable.');
      if (
        watermarkRequired &&
        (version?.mimeType === 'application/pdf' || /\.pdf$/i.test(file.snapshot.fileName ?? ''))
      )
        throw new ForbiddenException(
          'The project requires marked PDF delivery. Native archive export cannot bypass that policy.',
        );
      if (
        !version ||
        version.retentionRequestedAt ||
        version.quotaReleasedAt ||
        version.storageKey.startsWith('staging/')
      )
        throw new BadRequestException('A pinned handover binary is unavailable.');
      if (!file.snapshot.checksum || file.snapshot.checksum !== version.checksum)
        throw new BadRequestException(
          'Every handover binary requires a verified SHA-256 checksum.',
        );
      if (entries.some((entry) => entry.path.startsWith(`files/${version.id}.`))) continue;
      const extension =
        file.snapshot.fileName?.match(/\.([a-zA-Z0-9]{1,16})$/)?.[1].toLowerCase() ?? 'bin';
      entries.push({
        path: `files/${version.id}.${extension}`,
        size: Number(version.sizeBytes),
        checksum: version.checksum ?? undefined,
        open: () => this.storage!.getObjectStream(version.storageKey),
      });
    }
    await this.audit.log({
      workspaceId,
      userId: actorId,
      action: 'information.handover.export',
      resourceType: 'information_management',
      resourceId: id,
      details: { manifestHash: packageRow.manifestHash, binaryCount: entries.length },
    });
    return {
      fileName: `${packageRow.code}.tar`,
      stream: handoverArchive(
        {
          manifest: packageRow.manifest,
          manifestHash: packageRow.manifestHash,
          archiveFiles: entries.map((entry) => ({
            path: entry.path,
            size: entry.size,
            checksum: entry.checksum,
          })),
        },
        entries,
      ),
    };
  }
}
