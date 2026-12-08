import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Optional,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { advanceApproval, deadline } from './approval-progress';
import { Inject } from '@nestjs/common';
import { AUDIT_SINK, type AuditSink } from '@platform/ports';
import {
  ApprovalStepInstanceEntity,
  ApprovalWorkflowInstanceEntity,
} from '@entities/approval-workflow-instance.entity';
import type { ApprovalStepDef, ApprovalWorkflowDef } from '../presets/preset-types';
import { ESignService } from '@modules/esign/esign.service';
import { FileEntity } from '@entities/file.entity';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { Permission } from '@common/decorators/permissions.decorator';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import { snapshotHash } from '../information-management/information-snapshot';
import { assertPartyReviewer, eligiblePartyReviewers } from './approval-participants';
type ApprovalStartInput = {
  workspaceId: string;
  workflowKey: string;
  definition: ApprovalWorkflowDef;
  resourceType: 'FILE' | 'FILE_VERSION' | 'TRANSMITTAL';
  resourceId: string;
  startedBy: string;
  resourceSnapshot?: Record<string, unknown>;
  resourceSnapshotHash?: string;
};

@Injectable()
export class ApprovalExecutorService {
  constructor(
    @InjectRepository(ApprovalWorkflowInstanceEntity)
    private readonly instanceRepo: Repository<ApprovalWorkflowInstanceEntity>,
    @InjectRepository(ApprovalStepInstanceEntity)
    private readonly stepRepo: Repository<ApprovalStepInstanceEntity>,
    private readonly esign: ESignService,
    @Optional() private readonly access?: WorkspaceAccessService,
    @Optional() private readonly dataSource?: DataSource,
    @Optional() @Inject(AUDIT_SINK) private readonly audit?: AuditSink,
  ) {}

  async start(input: ApprovalStartInput): Promise<ApprovalWorkflowInstanceEntity> {
    if (this.dataSource)
      return this.dataSource.transaction(async (manager) => {
        const instances = manager.getRepository(ApprovalWorkflowInstanceEntity);
        if (typeof input.resourceSnapshot?.fileId === 'string') {
          const file = await manager.getRepository(FileEntity).findOne({
            where: { id: input.resourceSnapshot.fileId, workspaceId: input.workspaceId },
            lock: { mode: 'pessimistic_write' },
          });
          if (
            !file ||
            file.currentVersionId !== input.resourceId ||
            (file.lifecycleVersion ?? 0) !== input.resourceSnapshot.lifecycleVersion
          )
            throw new BadRequestException('File changed before approval could start.');
          if (
            (file.metadataVersion ?? 0) !== input.resourceSnapshot.metadataVersion ||
            file.name !== input.resourceSnapshot.fileName ||
            file.stateKey !== input.resourceSnapshot.stateKey
          )
            throw new BadRequestException('File metadata changed before approval could start.');
          const existing = await instances.findOne({
            where: {
              resourceType: input.resourceType,
              resourceId: input.resourceId,
              workflowKey: input.workflowKey,
              resourceSnapshotHash: input.resourceSnapshotHash,
              status: In(['PENDING', 'IN_PROGRESS']),
            },
          });
          if (existing) return existing;
        }
        return this.startWithRepositories(
          input,
          instances,
          manager.getRepository(ApprovalStepInstanceEntity),
          manager,
        );
      });
    return this.startWithRepositories(input, this.instanceRepo, this.stepRepo);
  }
  private async startWithRepositories(
    input: ApprovalStartInput,
    instanceRepo: Repository<ApprovalWorkflowInstanceEntity>,
    stepRepo: Repository<ApprovalStepInstanceEntity>,
    manager?: EntityManager,
  ): Promise<ApprovalWorkflowInstanceEntity> {
    if (
      input.definition.requireResourceSnapshot &&
      (!input.resourceSnapshot ||
        input.resourceSnapshotHash !== snapshotHash(input.resourceSnapshot))
    )
      throw new BadRequestException('Approval requires a valid resource snapshot.');
    if (!input.definition.steps?.length)
      throw new BadRequestException('Approval requires at least one step.');
    for (const step of input.definition.steps) {
      const users = [...new Set(step.approverUserIds ?? [])];
      for (const userId of users) await assertPartyReviewer(manager, input.workspaceId, step, input.resourceSnapshot ?? null, userId);
      if (
        !Number.isInteger(step.requiredApprovals ?? 1) ||
        (step.requiredApprovals ?? 1) < 1 ||
        users.length < (step.requiredApprovals ?? 1)
      )
        throw new BadRequestException('Approval quorum exceeds assigned reviewers.');
      if (
        input.definition.preventSelfApproval &&
        users.some(
          (userId) => userId === input.startedBy || userId === input.resourceSnapshot?.authorId,
        )
      )
        throw new ForbiddenException('Self approval is prohibited.');
    }
    if (input.resourceType === 'FILE') {
      const file = await instanceRepo.manager
        .getRepository(FileEntity)
        .findOneBy({ id: input.resourceId, workspaceId: input.workspaceId });
      if (!file?.currentVersionId)
        throw new BadRequestException('Approval requires a current file version.');
      input = { ...input, resourceType: 'FILE_VERSION', resourceId: file.currentVersionId };
    }
    const instance = instanceRepo.create({
      workspaceId: input.workspaceId,
      workflowKey: input.workflowKey,
      definitionSnapshot: input.definition,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      pinnedFileVersionId: input.resourceType === 'FILE_VERSION' ? input.resourceId : null,
      status: 'IN_PROGRESS',
      startedBy: input.startedBy,
      startedAt: new Date(),
      completedAt: null,
      resourceSnapshot: input.resourceSnapshot ?? null,
      resourceSnapshotHash: input.resourceSnapshotHash ?? null,
      dueAt: deadline(input.definition.slaHours),
    });
    const saved = await instanceRepo.save(instance);
    const steps = [...(input.definition.steps ?? [])].sort((a, b) => a.order - b.order);
    for (const step of steps) {
      for (const approverUserId of [...new Set(step.approverUserIds ?? [])]) {
        await stepRepo.save(
          stepRepo.create({
            workflowInstanceId: saved.id,
            stepKey: step.key,
            status: step.order === steps[0].order ? 'IN_PROGRESS' : 'WAITING',
            approverUserId,
            decidedAt: null,
            decisionComment: null,
            eSignEnvelopeId: null,
            dueAt:
              step.order === steps[0].order
                ? deadline(step.slaHours ?? input.definition.slaHours)
                : null,
            delegatedFrom: null,
          }),
        );
      }
    }
    saved.steps = await stepRepo.find({ where: { workflowInstanceId: saved.id } });
    await this.audit?.log(
      {
        workspaceId: input.workspaceId,
        userId: input.startedBy,
        action: 'approval.start',
        resourceType: 'approval_workflow',
        resourceId: saved.id,
        details: {
          workflowKey: input.workflowKey,
          resourceId: input.resourceId,
          resourceSnapshotHash: input.resourceSnapshotHash,
        },
      },
      manager,
    );
    return saved;
  }

  async decide(input: {
    instanceId: string;
    stepId: string;
    decision: 'APPROVED' | 'REJECTED';
    approverUserId: string;
    comment?: string;
  }): Promise<ApprovalWorkflowInstanceEntity> {
    // Signing providers advance in their own evidence transaction. Ordinary
    // decisions serialize on the workflow instance to protect parallel quorums.
    if (this.dataSource) {
      const instance = await this.instanceRepo.findOneBy({ id: input.instanceId });
      const decisionStep = await this.stepRepo.findOneBy({
        id: input.stepId,
        workflowInstanceId: input.instanceId,
      });
      if (
        !instance?.definitionSnapshot.steps.find((step) => step.key === decisionStep?.stepKey)
          ?.eSignRequired
      )
        return this.dataSource.transaction(async (manager) => {
          const instances = manager.getRepository(ApprovalWorkflowInstanceEntity);
          await instances.findOne({
            where: { id: input.instanceId },
            lock: { mode: 'pessimistic_write' },
          });
          return this.decideWithRepositories(
            input,
            instances,
            manager.getRepository(ApprovalStepInstanceEntity),
            manager,
          );
        });
    }
    return this.decideWithRepositories(input, this.instanceRepo, this.stepRepo);
  }

  private async decideWithRepositories(
    input: {
      instanceId: string;
      stepId: string;
      decision: 'APPROVED' | 'REJECTED';
      approverUserId: string;
      comment?: string;
    },
    instanceRepo: Repository<ApprovalWorkflowInstanceEntity>,
    stepRepo: Repository<ApprovalStepInstanceEntity>,
    manager?: EntityManager,
  ) {
    const instance = await instanceRepo.findOne({
      where: { id: input.instanceId },
    });
    if (!instance) {
      throw new NotFoundException('Approval instance not found');
    }
    const step = await stepRepo.findOne({ where: { id: input.stepId } });
    if (!step) {
      throw new NotFoundException('Approval step not found');
    }

    if (!['APPROVED', 'REJECTED'].includes(input.decision))
      throw new BadRequestException('Invalid approval decision.');
    if (
      step.workflowInstanceId !== instance.id ||
      !['IN_PROGRESS', 'PENDING'].includes(step.status) ||
      instance.status !== 'IN_PROGRESS'
    )
      throw new BadRequestException('Approval step is not active in this workflow.');
    if (step.approverUserId && step.approverUserId !== input.approverUserId)
      throw new ForbiddenException('This approval is assigned to another user.');
    if (
      this.access &&
      !(await this.access.hasEffectivePermissions(input.approverUserId, instance.workspaceId, [
        Permission.APPROVE,
      ]))
    )
      throw new ForbiddenException('Workspace approval permission is required.');
    if (
      instance.definitionSnapshot.preventSelfApproval &&
      (input.approverUserId === instance.startedBy ||
        input.approverUserId === instance.resourceSnapshot?.authorId)
    )
      throw new ForbiddenException('Self approval is prohibited.');
    if (
      input.decision === 'REJECTED' &&
      instance.definitionSnapshot.requireResourceSnapshot &&
      (input.comment?.trim().length ?? 0) < 3
    )
      throw new BadRequestException('A rejection reason is required.');
    step.status = input.decision;
    step.approverUserId = input.approverUserId;
    step.decidedAt = new Date();
    step.decisionComment = input.comment ?? null;

    const def = instance.definitionSnapshot;
    const stepDef = def.steps?.find((s) => s.key === step.stepKey);
    await assertPartyReviewer(manager, instance.workspaceId, stepDef, instance.resourceSnapshot, input.approverUserId);
    if (input.decision === 'APPROVED' && stepDef?.eSignRequired) {
      const envelope = step.eSignEnvelopeId
        ? await this.esign.refreshStatus(step.eSignEnvelopeId)
        : await this.esign.createEnvelopeForResource({
            provider: def.eSignHook?.provider ?? '',
            workspaceId: instance.workspaceId,
            resourceType: instance.resourceType,
            resourceId: instance.resourceId,
            approvalStepInstanceId: step.id,
            signerUserId: input.approverUserId,
          });
      step.eSignEnvelopeId = envelope.id;
      // The provider refresh may already have advanced this workflow atomically.
      if (envelope.status === 'SIGNED') {
        const refreshed = await this.stepRepo.findOneBy({ id: step.id });
        if (refreshed?.status === 'APPROVED') {
          const completed = await this.instanceRepo.findOneBy({ id: instance.id });
          if (completed) {
            completed.steps = await this.stepRepo.find({
              where: { workflowInstanceId: instance.id },
            });
            return completed;
          }
        }
      }
      if (envelope.status !== 'SIGNED') {
        step.status = 'IN_PROGRESS';
        // Creation has already persisted the binding. Never write a stale
        // IN_PROGRESS status over a completion received concurrently.
        await this.stepRepo.update(
          { id: step.id, status: 'IN_PROGRESS', eSignEnvelopeId: envelope.id },
          { decisionComment: input.comment ?? null },
        );
        const latest =
          (await this.instanceRepo.findOne({ where: { id: instance.id } })) ?? instance;
        latest.steps = await this.stepRepo.find({ where: { workflowInstanceId: instance.id } });
        return latest;
      }
    }
    await stepRepo.save(step);

    if (input.decision === 'REJECTED') {
      instance.status = 'REJECTED';
      instance.completedAt = new Date();
      await instanceRepo.save(instance);
      instance.steps = await stepRepo.find({
        where: { workflowInstanceId: instance.id },
      });
      await this.audit?.log(
        {
          workspaceId: instance.workspaceId,
          userId: input.approverUserId,
          action: 'approval.decision',
          resourceType: 'approval_workflow',
          resourceId: instance.id,
          details: {
            stepId: step.id,
            decision: input.decision,
            comment: input.comment,
            resourceSnapshotHash: instance.resourceSnapshotHash,
          },
        },
        manager,
      );
      return instance;
    }

    // Advance only after all quorums in the current stage have passed.
    const allSteps = await stepRepo.find({
      where: { workflowInstanceId: instance.id },
    });
    instance.status = advanceApproval(def, allSteps);
    if (instance.status !== 'IN_PROGRESS') instance.completedAt = new Date();
    for (const row of allSteps) await stepRepo.save(row);
    await instanceRepo.save(instance);
    await this.audit?.log(
      {
        workspaceId: instance.workspaceId,
        userId: input.approverUserId,
        action: 'approval.decision',
        resourceType: 'approval_workflow',
        resourceId: instance.id,
        details: {
          stepId: step.id,
          decision: input.decision,
          comment: input.comment,
          resourceSnapshotHash: instance.resourceSnapshotHash,
        },
      },
      manager,
    );
    instance.steps = allSteps;
    return instance;
  }

  async delegate(input: {
    instanceId: string;
    stepId: string;
    actorId: string;
    userId: string;
    reason: string;
  }) {
    if (!this.dataSource || !this.access)
      throw new BadRequestException('Delegation is unavailable.');
    if (input.reason.trim().length < 3)
      throw new BadRequestException('A delegation reason is required.');
    return this.dataSource.transaction(async (manager) => {
      const instances = manager.getRepository(ApprovalWorkflowInstanceEntity);
      const steps = manager.getRepository(ApprovalStepInstanceEntity);
      const instance = await instances.findOne({
        where: { id: input.instanceId },
        lock: { mode: 'pessimistic_write' },
      });
      const step = await steps.findOneBy({
        id: input.stepId,
        workflowInstanceId: input.instanceId,
      });
      if (
        !instance ||
        !step ||
        instance.status !== 'IN_PROGRESS' ||
        !['IN_PROGRESS', 'PENDING'].includes(step.status)
      )
        throw new BadRequestException('Approval step is not active.');
      if (
        !instance.definitionSnapshot.steps.find((item) => item.key === step.stepKey)
          ?.allowDelegation ||
        step.approverUserId !== input.actorId ||
        step.eSignEnvelopeId
      )
        throw new ForbiddenException('This step cannot be delegated.');
      if (
        !(await this.access!.hasEffectivePermissions(input.userId, instance.workspaceId, [
          Permission.APPROVE,
        ]))
      )
        throw new ForbiddenException('Delegate requires workspace approval permission.');
      if (
        !(await manager
          .getRepository(WorkspaceMemberEntity)
          .findOneBy({ workspaceId: instance.workspaceId, userId: input.userId }))
      )
        throw new ForbiddenException('Delegate must be a workspace member.');
      if (
        instance.definitionSnapshot.preventSelfApproval &&
        (input.userId === instance.startedBy ||
          input.userId === instance.resourceSnapshot?.authorId)
      )
        throw new ForbiddenException('Self approval is prohibited.');
      const others = await steps.find({ where: { workflowInstanceId: instance.id } });
      await assertPartyReviewer(manager, instance.workspaceId, instance.definitionSnapshot.steps.find(item => item.key === step.stepKey), instance.resourceSnapshot, input.userId);
      if (
        others.some(
          (row) =>
            row.id !== step.id &&
            row.stepKey === step.stepKey &&
            row.approverUserId === input.userId,
        )
      )
        throw new BadRequestException('A reviewer cannot count twice toward the same quorum.');
      step.delegatedFrom = step.approverUserId;
      step.approverUserId = input.userId;
      await steps.save(step);
      await this.audit?.log(
        {
          workspaceId: instance.workspaceId,
          userId: input.actorId,
          action: 'approval.delegate',
          resourceType: 'approval_workflow',
          resourceId: instance.id,
          details: { stepId: step.id, toUserId: input.userId, reason: input.reason },
        },
        manager,
      );
      return step;
    });
  }

  async delegates(instanceId: string, actorId: string) {
    const instance = await this.instanceRepo.findOneBy({ id: instanceId });
    if (
      !instance ||
      !this.dataSource ||
      !this.access ||
      !(await this.access.hasEffectivePermissions(actorId, instance.workspaceId, [
        Permission.APPROVE,
      ]))
    )
      throw new ForbiddenException();
    const assignments = await this.stepRepo.find({
      where: { workflowInstanceId: instanceId, approverUserId: actorId, status: 'IN_PROGRESS' },
    });
    if (!assignments.length) throw new ForbiddenException();
    const eligibleSets = await Promise.all(assignments.map(async assignment => {
      const definition = instance.definitionSnapshot.steps.find(step => step.key === assignment.stepKey);
      return definition ? eligiblePartyReviewers(this.dataSource!.manager, instance.workspaceId, definition, instance.resourceSnapshot) : new Set<string>();
    }));
    const members = await this.dataSource
      .getRepository(WorkspaceMemberEntity)
      .find({ where: { workspaceId: instance.workspaceId }, relations: ['user'] });
    const candidates = (
      await Promise.all(
        members.map(async (member) =>
          eligibleSets.some(eligible => !eligible || eligible.has(member.userId)) &&
          (!instance.definitionSnapshot.preventSelfApproval ||
            ![instance.startedBy, instance.resourceSnapshot?.authorId].includes(member.userId)) &&
          (await this.access!.hasEffectivePermissions(member.userId, instance.workspaceId, [
            Permission.APPROVE,
          ]))
            ? { value: member.userId, label: member.user?.name ?? member.userId }
            : null,
        ),
      )
    ).filter((item) => item !== null);
    return { items: candidates };
  }

  async listInbox(userId: string, workspaceId?: string): Promise<ApprovalStepInstanceEntity[]> {
    const steps = await this.stepRepo.find({
      where: [
        { status: 'IN_PROGRESS', approverUserId: userId, ...(workspaceId ? { workflowInstance: { workspaceId } } : {}) },
        { status: 'PENDING', approverUserId: userId, ...(workspaceId ? { workflowInstance: { workspaceId } } : {}) },
      ],
      relations: ['workflowInstance'],
      order: { createdAt: 'DESC' },
    });
    if (!this.access) return steps;
    const accessible = await Promise.all(
      steps.map(async (step) =>
        step.workflowInstance &&
        (await this.access!.hasEffectivePermissions(userId, step.workflowInstance.workspaceId, [
          Permission.APPROVE,
        ]))
          ? step
          : null,
      ),
    );
    return accessible.filter((step): step is ApprovalStepInstanceEntity => step !== null);
  }

  describeStepDef(
    instance: ApprovalWorkflowInstanceEntity,
    stepKey: string,
  ): ApprovalStepDef | undefined {
    return instance.definitionSnapshot?.steps?.find((s) => s.key === stepKey);
  }
}
