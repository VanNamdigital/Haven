import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { WorkspaceRole } from '@common/guards/workspace-role.enum';
import { Permission } from '@common/decorators/permissions.decorator';
import { AUDIT_SINK, type AuditSink } from '@platform/ports';
import { Inject, Optional } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { InformationReleaseEntity } from '@entities/information-management.entity';
import { FileVersionEntity } from '@entities/file-version.entity';
import { AntivirusScanStatus } from '@entities/enums';
import { resourceSnapshot, snapshotHash } from '../information-management/information-snapshot';
import { assertProjectTeam } from '../information-management/project-team-policy';
import { FileEntity } from '@entities/file.entity';
import { WorkspaceMemberEntity } from '@entities/workspace-member.entity';
import { ShareResourceType } from '@entities/enums';
import { ApprovalWorkflowInstanceEntity } from '@entities/approval-workflow-instance.entity';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { MetadataValueService } from '@modules/platform/metadata-schema/metadata-value.service';
import { evaluateTransitionGuard } from './transition-guard';
import { eligiblePartyReviewers } from './approval-participants';
import type { TransitionRequest, TransitionResult } from './workflow-runtime.types';
import type { LifecycleTransition, ResolvedPreset } from '../presets/preset-types';
import { RuleValidatorEngine } from '../rules/rule-validator-engine';
import { PresetEngineResolver } from '../presets/preset-engine-resolver.service';
import { ApprovalExecutorService } from './approval-executor.service';

const ROLE_ALIASES: Record<string, WorkspaceRole[]> = {
  owner: [WorkspaceRole.OWNER],
  manager: [WorkspaceRole.MANAGER, WorkspaceRole.WORKSPACE_ADMIN],
  editor: [WorkspaceRole.EDITOR],
  contributor: [WorkspaceRole.CONTRIBUTOR],
};

@Injectable()
export class WorkflowRuntimeService {
  constructor(
    private readonly presetResolver: PresetEngineResolver,
    private readonly ruleEngine: RuleValidatorEngine,
    private readonly access: WorkspaceAccessService,
    private readonly metadataValues: MetadataValueService,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepository: Repository<WorkspaceMemberEntity>,
    @InjectRepository(ApprovalWorkflowInstanceEntity)
    private readonly approvalRepository: Repository<ApprovalWorkflowInstanceEntity>,
    private readonly approvalExecutor: ApprovalExecutorService,
    @Inject(AUDIT_SINK) private readonly auditSink: AuditSink,
    @Optional() private readonly dataSource?: DataSource,
  ) {}

  async transition(req: TransitionRequest): Promise<TransitionResult> {
    const file = await this.fileRepository.findOne({ where: { id: req.fileId, isDeleted: false } });
    if (!file)
      throw new NotFoundException({ message: 'File not found.', errorCode: 'FILE_NOT_FOUND' });
    const allowed = await this.access.hasEffectivePermissions(
      req.actorId,
      file.workspaceId,
      [Permission.EDIT],
      {
        type: ShareResourceType.FILE,
        id: file.id,
      },
    );
    if (!allowed)
      throw new ForbiddenException({
        message: 'You cannot transition this file.',
        errorCode: 'PERMISSION_DENIED',
      });

    const preset = await this.presetResolver.resolve(file.workspaceId);
    if (preset.informationManagement?.enabled && file.antivirusScanStatus !== AntivirusScanStatus.CLEAN) throw new BadRequestException('Information exchange requires an available, clean file.');
    const metadataResponse = await this.metadataValues.getFileMetadata(file.id);
    const metadata = Object.fromEntries(
      metadataResponse.values.map(({ fieldKey, value }) => [fieldKey, value]),
    );
    if (preset.informationManagement?.requireRegisteredTeams && preset.informationManagement.releaseStates.includes(req.toState)) {
      await assertProjectTeam(this.fileRepository.manager, file.workspaceId, metadata.task_team);
    }
    const member = await this.memberRepository.findOne({
      where: { workspaceId: file.workspaceId, userId: req.actorId },
    });
    if (!member)
      throw new ForbiddenException({
        message: 'Workspace membership is required.',
        errorCode: 'WORKSPACE_MEMBERSHIP_REQUIRED',
      });
    if (file.stateKey && file.stateKey !== req.fromState) {
      throw new BadRequestException({
        message: 'The file state changed. Refresh and retry.',
        errorCode: 'FILE_STATE_CHANGED',
      });
    }
    if (!file.stateKey && preset.lifecycleStates[0]?.key !== req.fromState) {
      throw new BadRequestException({
        message: 'The requested source state is not the initial workspace state.',
        errorCode: 'FILE_STATE_INVALID',
      });
    }

    const transitionRequest = {
      ...req,
      workspaceId: file.workspaceId,
      fromState: file.stateKey ?? req.fromState,
      actorRoles: [member.role],
      metadata,
    };
    const targetState = preset.lifecycleStates.find((state) => state.key === req.toState);
    const allowedRoles = (targetState?.allowedRoles ?? []).flatMap(
      (role) => ROLE_ALIASES[role] ?? [],
    );
    if (allowedRoles.length > 0 && !allowedRoles.includes(member.role)) {
      throw new ForbiddenException({
        message: 'Your workspace role cannot enter this state.',
        errorCode: 'LIFECYCLE_ROLE_DENIED',
      });
    }
    const result = await this.transitionWithPreset(transitionRequest, preset);
    const requiresApproval = result.violations.some(
      (violation) => violation.code === 'APPROVAL_INCOMPLETE',
    );
    if (!result.allowed && !requiresApproval) return result;

    // Validate the resource before opening an approval as well as before
    // persisting a successful transition.
    const ruleResult = await this.ruleEngine.validate(
      {
        resourceType: 'FILE',
        action: 'transition',
        fileName: file.name,
        extension: file.extension,
        mimeType: file.mimeType,
        sizeBytes: Number(file.sizeBytes),
        metadata,
        actorId: req.actorId,
        workspaceId: file.workspaceId,
      },
      preset.validationRules,
    );
    if (!ruleResult.ok)
      return { ...ruleResult, allowed: false, newFileStateKey: null, actionsTriggered: [] };

    if (!result.allowed || !result.newFileStateKey) {
      if (requiresApproval) {
        const approvalKey = preset.lifecycleTransitions
          .find((transition) => transition.from === req.fromState && transition.to === req.toState)
          ?.guards?.find((guard) => guard.type === 'approval_complete')?.config?.workflowKey;
        if (typeof approvalKey === 'string') {
          await this.startApproval({
            fileId: file.id,
            workflowKey: approvalKey,
            actorId: req.actorId,
          });
        }
      }
      return result;
    }

    const persist = async (
      repository: Repository<FileEntity>,
      releases?: Repository<InformationReleaseEntity>,
      versions?: Repository<FileVersionEntity>,
      manager?: EntityManager,
    ) => {
      const snapshot = resourceSnapshot(file, metadata, preset.bindingId);
      if (manager && preset.informationManagement?.requireRegisteredTeams && preset.informationManagement.releaseStates.includes(req.toState)) {
        await assertProjectTeam(manager, file.workspaceId, metadata.task_team);
      }
      if (preset.informationManagement?.enabled && versions) {
        const version = await versions.findOneBy({
          id: file.currentVersionId ?? '',
          fileId: file.id,
        });
        if (
          !version ||
          version.retentionRequestedAt ||
          version.quotaReleasedAt ||
          version.storageKey.startsWith('staging/')
        )
          throw new BadRequestException({
            errorCode: 'RELEASE_VERSION_UNAVAILABLE',
            message: 'Release requires an available file version.',
          });
        Object.assign(snapshot, {
          checksum: version.checksum,
          versionNumber: version.versionNumber,
        });
      }
      const update = await repository
        .createQueryBuilder()
        .update(FileEntity)
        .set({
          stateKey: result.newFileStateKey!,
          presetBindingId: preset.bindingId,
          lifecycleVersion: (file.lifecycleVersion ?? 0) + 1,
        })
        .where('id = :fileId', { fileId: file.id })
        .andWhere('workspaceId = :workspaceId', { workspaceId: file.workspaceId })
        .andWhere(file.stateKey ? 'stateKey = :fromState' : 'stateKey IS NULL', {
          fromState: file.stateKey,
        })
        .andWhere(
          file.currentVersionId ? 'currentVersionId = :versionId' : 'currentVersionId IS NULL',
          { versionId: file.currentVersionId },
        )
        .andWhere('isDeleted = false')
        .andWhere('lifecycleVersion = :lifecycleVersion', {
          lifecycleVersion: file.lifecycleVersion ?? 0,
        })
        .andWhere('metadataVersion = :metadataVersion', { metadataVersion: file.metadataVersion ?? 0 })
        .andWhere('name = :fileName', { fileName: file.name })
        // PostgreSQL timestamps retain microseconds, while the pg driver reads
        // a JavaScript Date at millisecond precision. Exact timestamp equality
        // rejects unchanged rows created/updated by SQL now().
        .andWhere(file.updatedAt ? `date_trunc('milliseconds', "updated_at") = :updatedAt` : '1 = 1', {
          updatedAt: file.updatedAt,
        })
        .execute();
      if (update.affected !== 1) {
        throw new BadRequestException({
          message: 'The file state changed. Refresh and retry.',
          errorCode: 'FILE_STATE_CHANGED',
        });
      }
      if (preset.informationManagement?.enabled && releases && file.currentVersionId) {
        const approvals = await this.approvalRepository.find({
          where: {
            resourceType: 'FILE_VERSION',
            resourceId: file.currentVersionId,
            status: 'APPROVED',
          },
        });
        await releases.save(
          releases.create({
            workspaceId: file.workspaceId,
            fileId: file.id,
            fileVersionId: file.currentVersionId,
            lifecycleVersion: (file.lifecycleVersion ?? 0) + 1,
            fromState: transitionRequest.fromState,
            toState: result.newFileStateKey!,
            fileName: file.name,
            snapshot,
            snapshotHash: snapshotHash(snapshot),
            approvalIds: approvals
              .filter(
                (a) =>
                  a.resourceSnapshotHash ===
                  snapshotHash(resourceSnapshot(file, metadata, preset.bindingId)),
              )
              .map((a) => a.id),
            reason: req.reason?.trim() ?? null,
            createdBy: req.actorId,
          }),
        );
      }
      await this.auditSink.log(
        {
          workspaceId: file.workspaceId,
          userId: req.actorId,
          action: 'file.lifecycle.transition',
          resourceType: 'file',
          resourceId: file.id,
          details: {
            fromState: transitionRequest.fromState,
            toState: result.newFileStateKey,
            fileVersionId: file.currentVersionId,
            presetBindingId: preset.bindingId,
            actions: result.actionsTriggered,
          },
        },
        manager,
      );
    };
    if (this.dataSource)
      await this.dataSource.transaction((manager) =>
        persist(
          manager.getRepository(FileEntity),
          manager.getRepository(InformationReleaseEntity),
          manager.getRepository(FileVersionEntity),
          manager,
        ),
      );
    else await persist(this.fileRepository);
    return result;
  }

  async transitionWithPreset(
    req: TransitionRequest,
    preset: ResolvedPreset,
  ): Promise<TransitionResult> {
    const edge: LifecycleTransition | undefined = preset.lifecycleTransitions.find(
      (transition) => transition.from === req.fromState && transition.to === req.toState,
    );
    if (!edge) {
      return {
        allowed: false,
        newFileStateKey: null,
        violations: [
          {
            ruleKey: 'lifecycle',
            field: null,
            severity: 'BLOCK',
            code: 'TRANSITION_NOT_ALLOWED',
            message: `No transition from '${req.fromState}' to '${req.toState}'.`,
          },
        ],
        actionsTriggered: [],
      };
    }
    return this.applyGuards(req, edge, preset);
  }

  async startApproval(input: { fileId: string; workflowKey: string; actorId: string; expectedFileVersionId?: string }) {
    const file = await this.fileRepository.findOne({
      where: { id: input.fileId, isDeleted: false },
    });
    if (!file)
      throw new NotFoundException({ message: 'File not found.', errorCode: 'FILE_NOT_FOUND' });
    const canEdit = await this.access.hasEffectivePermissions(
      input.actorId,
      file.workspaceId,
      [Permission.EDIT],
      {
        type: ShareResourceType.FILE,
        id: file.id,
      },
    );
    if (!canEdit)
      throw new ForbiddenException({
        message: 'You cannot start approval for this file.',
        errorCode: 'PERMISSION_DENIED',
      });

    if (input.expectedFileVersionId && input.expectedFileVersionId !== file.currentVersionId)
      throw new ConflictException({ errorCode: 'APPROVAL_VERSION_CHANGED', message: 'The current file version changed. Refresh before submitting for approval.' });

    const preset = await this.presetResolver.resolve(file.workspaceId);
    const definition = preset.approvalWorkflows.find(
      (workflow) => workflow.key === input.workflowKey,
    );
    if (preset.informationManagement?.enabled && file.antivirusScanStatus !== AntivirusScanStatus.CLEAN) throw new BadRequestException('Approval requires an available, clean file.');
    if (!definition)
      throw new NotFoundException({
        message: 'Approval workflow is not configured in the active preset.',
        errorCode: 'PRESET_APPROVAL_WORKFLOW_NOT_FOUND',
      });
    if (!file.currentVersionId)
      throw new BadRequestException({
        message: 'Approval requires a current file version.',
        errorCode: 'APPROVAL_VERSION_REQUIRED',
      });

    const approvalEdges = preset.lifecycleTransitions.filter((edge) =>
      edge.guards?.some(
        (guard) =>
          guard.type === 'approval_complete' && guard.config.workflowKey === definition.key,
      ),
    );
    const fromState = file.stateKey ?? preset.lifecycleStates[0]?.key ?? '';
    const approvalEdge = approvalEdges.find((edge) => edge.from === fromState);
    if (approvalEdges.length > 0 && !approvalEdge) {
      throw new BadRequestException({
        message: 'This approval workflow cannot start in the current file state.',
        errorCode: 'APPROVAL_STATE_INVALID',
      });
    }
    const metadataResponse = await this.metadataValues.getFileMetadata(file.id);
    const metadata = Object.fromEntries(
      metadataResponse.values.map(({ fieldKey, value }) => [fieldKey, value]),
    );
    const member = await this.memberRepository.findOne({
      where: { workspaceId: file.workspaceId, userId: input.actorId },
    });
    if (preset.informationManagement?.requireRegisteredTeams) {
      await assertProjectTeam(this.fileRepository.manager, file.workspaceId, metadata.task_team);
    }
    if (!member)
      throw new ForbiddenException({
        message: 'Workspace membership is required.',
        errorCode: 'WORKSPACE_MEMBERSHIP_REQUIRED',
      });
    for (const guard of approvalEdge?.guards ?? []) {
      if (guard.type === 'approval_complete') continue;
      const valid = await evaluateTransitionGuard(guard, {
        fileId: file.id,
        actorId: input.actorId,
        fromState,
        toState: approvalEdge!.to,
        metadata,
        actorRoles: [member.role],
      });
      if (!valid)
        throw new BadRequestException({
          message: 'File metadata or role does not meet the approval entry requirements.',
          errorCode: 'APPROVAL_ENTRY_INVALID',
        });
    }
    const validation = await this.ruleEngine.validate(
      {
        resourceType: 'FILE',
        action: 'transition',
        fileName: file.name,
        extension: file.extension,
        mimeType: file.mimeType,
        sizeBytes: Number(file.sizeBytes),
        metadata,
        actorId: input.actorId,
        workspaceId: file.workspaceId,
      },
      preset.validationRules,
    );
    if (!validation.ok)
      throw new BadRequestException({
        message: 'File validation must pass before approval starts.',
        errorCode: 'APPROVAL_ENTRY_INVALID',
        violations: validation.violations,
      });

    const snapshot = resourceSnapshot(file, metadata, preset.bindingId);
    const hash = snapshotHash(snapshot);
    const existing = await this.approvalRepository.findOne({
      where: {
        resourceType: 'FILE_VERSION',
        resourceId: file.currentVersionId,
        workflowKey: definition.key,
        status: In(['PENDING', 'IN_PROGRESS']),
        ...(definition.requireResourceSnapshot ? { resourceSnapshotHash: hash } : {}),
      },
    });
    if (existing) return existing;

    const members = await this.memberRepository.find({ where: { workspaceId: file.workspaceId } });
    const partyReviewers = new Map(await Promise.all(definition.steps.map(async step => [step.key, await eligiblePartyReviewers(this.dataSource?.manager, file.workspaceId, step, snapshot)] as const)));
    const assignedDefinition = {
      ...definition,
      steps: definition.steps.map((step) => {
        const allowedRoles = (step.approverRoles ?? []).flatMap((role) => ROLE_ALIASES[role] ?? []);
        const approvers = members.filter(
          (candidate) =>
            (step.approverUserIds?.length
              ? step.approverUserIds.includes(candidate.userId)
              : allowedRoles.includes(candidate.role)) &&
            (!definition.preventSelfApproval ||
              (candidate.userId !== input.actorId && candidate.userId !== file.createdBy)) &&
            (!partyReviewers.get(step.key) || partyReviewers.get(step.key)!.has(candidate.userId)),
        );
        if (approvers.length < (step.requiredApprovals ?? 1)) {
          throw new BadRequestException({
            message: `No workspace member is assigned to approval step '${step.key}'.`,
            errorCode: partyReviewers.get(step.key) ? 'APPROVAL_PARTY_ROLE_REQUIRED' : 'APPROVAL_ASSIGNEE_NOT_FOUND',
          });
        }
        return { ...step, approverUserIds: approvers.map((approver) => approver.userId) };
      }),
    };
    return this.approvalExecutor.start({
      workspaceId: file.workspaceId,
      workflowKey: definition.key,
      definition: assignedDefinition,
      resourceType: 'FILE_VERSION',
      resourceId: file.currentVersionId,
      startedBy: input.actorId,
      resourceSnapshot: snapshot,
      resourceSnapshotHash: hash,
    });
  }

  listAllowedTransitions(fromState: string, preset: ResolvedPreset): LifecycleTransition[] {
    return preset.lifecycleTransitions.filter((transition) => transition.from === fromState);
  }

  getRuleEngine(): RuleValidatorEngine {
    return this.ruleEngine;
  }

  private async applyGuards(
    req: TransitionRequest,
    edge: LifecycleTransition,
    preset: ResolvedPreset,
  ): Promise<TransitionResult> {
    for (const guard of edge.guards ?? []) {
      const approvalKey =
        typeof guard.config?.workflowKey === 'string'
          ? guard.config.workflowKey
          : preset.approvalWorkflows.length === 1
            ? preset.approvalWorkflows[0].key
            : null;
      const ok = await evaluateTransitionGuard(guard, req, (resourceId) =>
        approvalKey && preset.approvalWorkflows.some((workflow) => workflow.key === approvalKey)
          ? this.hasCompletedApproval(resourceId, approvalKey, preset)
          : Promise.resolve(false),
      );
      if (!ok) {
        return {
          allowed: false,
          newFileStateKey: null,
          violations: [
            {
              ruleKey: `guard:${guard.type}`,
              field:
                guard.type === 'metadata_value' && typeof guard.config?.key === 'string'
                  ? guard.config.key
                  : null,
              severity: 'BLOCK',
              code:
                guard.type === 'approval_complete'
                  ? 'APPROVAL_INCOMPLETE'
                  : guard.type === 'metadata_value'
                    ? 'METADATA_VALUE_INVALID'
                    : 'GUARD_FAILED',
              message:
                guard.type === 'approval_complete'
                  ? 'Approval must be completed before this transition.'
                  : guard.type === 'metadata_value'
                    ? `Giá trị '${guard.config.key}' không phù hợp với trạng thái đích.`
                    : `Chuyển trạng thái bị chặn: ${guard.type}`,
            },
          ],
          actionsTriggered: [],
        };
      }
    }
    return {
      allowed: true,
      newFileStateKey: req.toState,
      violations: [],
      actionsTriggered: edge.actions ?? [],
    };
  }

  private async hasCompletedApproval(
    resourceId: string,
    workflowKey: string,
    preset: ResolvedPreset,
  ): Promise<boolean> {
    const file = await this.fileRepository.findOneBy({ id: resourceId, isDeleted: false });
    if (!file?.currentVersionId) return false;
    const requireSnapshot = preset.approvalWorkflows.find(
      (workflow) => workflow.key === workflowKey,
    )?.requireResourceSnapshot;
    const response = requireSnapshot ? await this.metadataValues.getFileMetadata(file.id) : null;
    const metadata = response
      ? Object.fromEntries(response.values.map(({ fieldKey, value }) => [fieldKey, value]))
      : {};
    const approved = await this.approvalRepository.findOne({
      where: {
        resourceType: 'FILE_VERSION',
        resourceId: file.currentVersionId,
        workflowKey,
        status: 'APPROVED',
        ...(requireSnapshot
          ? {
              resourceSnapshotHash: snapshotHash(
                resourceSnapshot(file, metadata, preset.bindingId),
              ),
            }
          : {}),
      },
      order: { completedAt: 'DESC' },
    });
    return Boolean(approved);
  }

  async history(fileId: string, actorId: string) {
    const file = await this.fileRepository.findOneBy({ id: fileId, isDeleted: false });
    if (!file) throw new NotFoundException('File not found.');
    if (
      !(await this.access.hasEffectivePermissions(actorId, file.workspaceId, [Permission.VIEW], {
        type: ShareResourceType.FILE,
        id: fileId,
      }))
    )
      throw new ForbiddenException();
    return {
      items: this.dataSource
        ? await this.dataSource
            .getRepository(InformationReleaseEntity)
            .find({
              where: { fileId, workspaceId: file.workspaceId },
              order: { lifecycleVersion: 'DESC' },
            })
        : [],
    };
  }
}
