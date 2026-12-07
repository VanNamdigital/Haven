import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, LessThan, Repository } from 'typeorm';
import { Permission } from '@common/decorators/permissions.decorator';
import { PaginatedResult, resolvePagination } from '@common/dto/pagination-query.dto';
import {
  createWorkflowTemplateVersionSnapshot,
  findWorkflowTemplateVersionStep,
  WorkflowTemplateVersionSnapshot,
  WorkflowTemplateVersionStepSnapshot,
} from '@common/contracts/workflow-template-version';
import {
  ApprovalActionEntity,
  ApprovalActionType,
  FileEntity,
  FileVersionEntity,
  FileVersionStatus,
  ShareResourceType,
  TaskEntity,
  TaskStatus,
  TaskType,
  UserEntity,
  WorkflowAssigneeType,
  WorkflowInstanceEntity,
  WorkflowInstanceStatus,
  WorkflowStepEntity,
  WorkflowStepInstanceEntity,
  WorkflowStepInstanceStatus,
  WorkflowTemplateEntity,
  WorkflowTemplateVersionEntity,
  WorkspaceMemberEntity,
} from '@entities/index';
import { WorkspaceRole } from '@common/guards/workspace-role.enum';
import { AuditService } from '@modules/audit/audit.service';
import { createDomainEvent } from '@platform/events/domain-event';
import { EVENT_PUBLISHER_PORT, type EventPublisherPort } from '@platform/ports';
import { Inject } from '@nestjs/common';
import { isAvailableAntivirusScanStatus } from '@modules/files/upload-antivirus-policy';
import { NotificationsService } from '@modules/notifications/notifications.service';
import { WorkflowTasksService } from '@modules/tasks/workflow-tasks.service';
import { EventsGateway } from '@modules/ws/events.gateway';
import { CreateWorkspaceDocumentLinkDto } from '@modules/workspace-document-links/dto-workspace-document-links';
import { WorkspaceDocumentLinksService } from '@modules/workspace-document-links/workspace-document-links.service';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import {
  CreateWorkflowTemplateDto,
  DelegateWorkflowDto,
  StartWorkflowDto,
  UpdateWorkflowTemplateDto,
  WorkflowActionDto,
  WorkflowInstanceQueryDto,
  WorkflowTemplateQueryDto,
  WorkflowStepDto,
} from './dto-workflows';

type Actor = { id: string };
type WorkflowTaskAction = 'approve' | 'reject' | 'request_changes';
type WorkflowStepDefinition = WorkflowStepEntity | WorkflowTemplateVersionStepSnapshot;

const ACTIVE_WORKFLOW_STATUSES = new Set<WorkflowInstanceStatus>([
  WorkflowInstanceStatus.RUNNING,
  WorkflowInstanceStatus.WAITING_APPROVAL,
  WorkflowInstanceStatus.WAITING_CHANGES,
]);

@Injectable()
export class WorkflowsService {
  private readonly logger = new Logger(WorkflowsService.name);

  constructor(
    @InjectRepository(WorkflowTemplateEntity)
    private readonly templateRepository: Repository<WorkflowTemplateEntity>,
    @InjectRepository(WorkflowStepEntity)
    private readonly stepRepository: Repository<WorkflowStepEntity>,
    @InjectRepository(WorkflowTemplateVersionEntity)
    private readonly templateVersionRepository: Repository<WorkflowTemplateVersionEntity>,
    @InjectRepository(WorkflowInstanceEntity)
    private readonly instanceRepository: Repository<WorkflowInstanceEntity>,
    @InjectRepository(WorkflowStepInstanceEntity)
    private readonly stepInstanceRepository: Repository<WorkflowStepInstanceEntity>,
    @InjectRepository(ApprovalActionEntity)
    private readonly approvalActionRepository: Repository<ApprovalActionEntity>,
    @InjectRepository(FileEntity)
    private readonly fileRepository: Repository<FileEntity>,
    @InjectRepository(FileVersionEntity)
    private readonly fileVersionRepository: Repository<FileVersionEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly membershipRepository: Repository<WorkspaceMemberEntity>,
    private readonly workspaceAccessService: WorkspaceAccessService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
    private readonly eventsGateway: EventsGateway,
    private readonly documentLinksService: WorkspaceDocumentLinksService,
    private readonly workflowTasksService: WorkflowTasksService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @Inject(EVENT_PUBLISHER_PORT)
    private readonly eventPublisher: EventPublisherPort,
  ) {}

  async listTemplates(
    actor: Actor,
    query: WorkflowTemplateQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    const workspaceId = query.workspaceId;
    if (!workspaceId) {
      throw new BadRequestException({
        message: 'workspaceId is required.',
        errorCode: 'WORKSPACE_ID_REQUIRED',
      });
    }
    await this.assertWorkspacePermission(actor, workspaceId, [Permission.VIEW]);
    const { page, limit, skip } = resolvePagination(query);
    const [templates, total] = await this.templateRepository.findAndCount({
      where: { workspaceId },
      order: { updatedAt: 'DESC' },
      skip,
      take: limit,
    });
    return {
      items: await Promise.all(templates.map((template) => this.serializeTemplate(template))),
      total,
      page,
      limit,
    };
  }

  async createTemplate(
    actor: Actor,
    body: CreateWorkflowTemplateDto,
  ): Promise<Record<string, unknown>> {
    await this.assertWorkspacePermission(actor, body.workspaceId, [Permission.WORKFLOW_MANAGE]);
    this.validateSteps(body.steps);
    await this.assertStepAssignees(body.workspaceId, body.steps);

    const { template, version } = await this.dataSource.transaction(async (manager) => {
      const templateRepository = manager.getRepository(WorkflowTemplateEntity);
      const template = await templateRepository.save(
        templateRepository.create({
          workspaceId: body.workspaceId,
          name: body.name.trim(),
          description: body.description?.trim() ?? '',
          documentType: body.documentType?.trim() || null,
          isActive: body.isActive ?? true,
          currentVersion: 1,
          createdBy: actor.id,
        }),
      );
      const steps = await this.replaceTemplateSteps(template.id, body.steps, manager);
      const version = await this.createTemplateVersion(
        manager,
        template,
        template.currentVersion,
        steps,
        actor.id,
      );
      return { template, version };
    });
    await this.audit(
      'workflow_template.create',
      actor,
      template.workspaceId,
      'workflow_template',
      template.id,
      {
        name: template.name,
        stepCount: body.steps.length,
        version: version.versionNumber,
      },
    );
    return this.serializeTemplate(template);
  }

  async getTemplate(actor: Actor, templateId: string): Promise<Record<string, unknown>> {
    const template = await this.templateRepository.findOne({ where: { id: templateId } });
    if (!template) {
      throw new NotFoundException({
        message: 'Workflow template not found.',
        errorCode: 'WORKFLOW_TEMPLATE_NOT_FOUND',
      });
    }
    await this.assertWorkspacePermission(actor, template.workspaceId, [Permission.VIEW]);
    return this.serializeTemplate(template);
  }

  async updateTemplate(
    actor: Actor,
    templateId: string,
    body: UpdateWorkflowTemplateDto,
  ): Promise<Record<string, unknown>> {
    const existingTemplate = await this.templateRepository.findOne({ where: { id: templateId } });
    if (!existingTemplate) {
      throw new NotFoundException({
        message: 'Workflow template not found.',
        errorCode: 'WORKFLOW_TEMPLATE_NOT_FOUND',
      });
    }
    await this.assertWorkspacePermission(actor, existingTemplate.workspaceId, [
      Permission.WORKFLOW_MANAGE,
    ]);
    if (body.steps) {
      this.validateSteps(body.steps);
      await this.assertStepAssignees(existingTemplate.workspaceId, body.steps);
    }

    const { template: saved, version } = await this.dataSource.transaction(async (manager) => {
      const templateRepository = manager.getRepository(WorkflowTemplateEntity);
      const template = await templateRepository.findOne({
        where: { id: templateId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!template) {
        throw new NotFoundException({
          message: 'Workflow template not found.',
          errorCode: 'WORKFLOW_TEMPLATE_NOT_FOUND',
        });
      }
      const existingSteps = await manager.find(WorkflowStepEntity, {
        where: { workflowTemplateId: template.id },
        order: { stepOrder: 'ASC' },
      });
      await this.ensureCurrentTemplateVersion(manager, template, existingSteps);

      if (body.name !== undefined) template.name = body.name.trim();
      if (body.description !== undefined) template.description = body.description.trim();
      if (body.documentType !== undefined)
        template.documentType = body.documentType?.trim() || null;
      if (body.isActive !== undefined) template.isActive = body.isActive;

      const definitionChanged = this.hasTemplateDefinitionChange(body);
      if (!definitionChanged) {
        return { template: await templateRepository.save(template), version: null };
      }

      const saved = await templateRepository.save(template);
      const steps = body.steps
        ? await this.replaceTemplateSteps(saved.id, body.steps, manager)
        : await manager.find(WorkflowStepEntity, {
            where: { workflowTemplateId: saved.id },
            order: { stepOrder: 'ASC' },
          });
      saved.currentVersion = Math.max(1, saved.currentVersion) + 1;
      const versionedTemplate = await templateRepository.save(saved);
      const version = await this.createTemplateVersion(
        manager,
        versionedTemplate,
        versionedTemplate.currentVersion,
        steps,
        actor.id,
      );
      return { template: versionedTemplate, version };
    });
    await this.audit(
      'workflow_template.update',
      actor,
      saved.workspaceId,
      'workflow_template',
      saved.id,
      {
        name: saved.name,
        stepsChanged: Boolean(body.steps),
        version: version?.versionNumber ?? null,
      },
    );
    return this.serializeTemplate(saved);
  }

  async deleteTemplate(actor: Actor, templateId: string): Promise<void> {
    const template = await this.templateRepository.findOne({ where: { id: templateId } });
    if (!template) {
      throw new NotFoundException({
        message: 'Workflow template not found.',
        errorCode: 'WORKFLOW_TEMPLATE_NOT_FOUND',
      });
    }
    await this.assertWorkspacePermission(actor, template.workspaceId, [Permission.WORKFLOW_MANAGE]);
    const activeInstances = await this.instanceRepository.count({
      where: {
        workflowTemplateId: template.id,
        status: In([...ACTIVE_WORKFLOW_STATUSES]),
      },
    });
    if (activeInstances > 0) {
      throw new BadRequestException({
        message: 'Workflow template has active workflow instances. Disable it instead of deleting.',
        errorCode: 'WORKFLOW_TEMPLATE_IN_USE',
      });
    }
    await this.templateRepository.delete({ id: template.id });
    await this.audit(
      'workflow_template.delete',
      actor,
      template.workspaceId,
      'workflow_template',
      template.id,
      {},
    );
  }

  async startWorkflow(
    actor: Actor,
    fileVersionId: string,
    body: StartWorkflowDto,
  ): Promise<Record<string, unknown>> {
    const submitted = await this.dataSource.transaction(async (manager) => {
      const version = await manager.findOne(FileVersionEntity, {
        where: { id: fileVersionId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!version)
        throw new NotFoundException({
          message: 'File version not found.',
          errorCode: 'FILE_VERSION_NOT_FOUND',
        });
      const file = await manager.findOne(FileEntity, {
        where: { id: version.fileId, isDeleted: false },
      });
      if (!file)
        throw new NotFoundException({ message: 'File not found.', errorCode: 'FILE_NOT_FOUND' });
      if (file.workspaceId !== body.workspaceId) {
        throw new ForbiddenException({
          message: 'File version belongs to another workspace.',
          errorCode: 'WORKFLOW_FILE_WORKSPACE_MISMATCH',
        });
      }
      await this.assertWorkspacePermission(actor, file.workspaceId, [Permission.EDIT], {
        type: ShareResourceType.FILE,
        id: file.id,
      });
      if (!isAvailableAntivirusScanStatus(file.antivirusScanStatus)) {
        throw new ForbiddenException({
          message: 'File must have a clean antivirus scan before workflow submission.',
          errorCode: 'WORKFLOW_FILE_NOT_CLEAN',
        });
      }
      if (version.status === FileVersionStatus.APPROVED) {
        throw new BadRequestException({
          message:
            'Approved file versions are immutable. Upload a new version before starting a new workflow.',
          errorCode: 'WORKFLOW_VERSION_ALREADY_APPROVED',
        });
      }

      const activeWorkflowCount = await manager.count(WorkflowInstanceEntity, {
        where: {
          fileVersionId: version.id,
          status: In([...ACTIVE_WORKFLOW_STATUSES]),
        },
      });
      if (activeWorkflowCount > 0) {
        throw new BadRequestException({
          message: 'This file version already has an active workflow.',
          errorCode: 'WORKFLOW_VERSION_ALREADY_ACTIVE',
        });
      }

      const template = await manager.findOne(WorkflowTemplateEntity, {
        where: { id: body.workflowTemplateId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!template)
        throw new NotFoundException({
          message: 'Active workflow template not found.',
          errorCode: 'WORKFLOW_TEMPLATE_NOT_FOUND',
        });
      if (template.workspaceId !== file.workspaceId || !template.isActive) {
        throw new NotFoundException({
          message: 'Active workflow template not found.',
          errorCode: 'WORKFLOW_TEMPLATE_NOT_FOUND',
        });
      }
      const steps = await manager.find(WorkflowStepEntity, {
        where: { workflowTemplateId: template.id },
        order: { stepOrder: 'ASC' },
      });
      if (steps.length === 0) {
        throw new BadRequestException({
          message: 'Workflow template has no steps.',
          errorCode: 'WORKFLOW_TEMPLATE_EMPTY',
        });
      }
      const templateVersion = await this.ensureCurrentTemplateVersion(manager, template, steps);
      const firstStep = steps[0];
      const now = new Date();
      const instance = await manager.save(
        manager.create(WorkflowInstanceEntity, {
          workflowTemplateId: template.id,
          workflowTemplateVersionId: templateVersion.id,
          workspaceId: file.workspaceId,
          fileId: file.id,
          fileVersionId: version.id,
          status: WorkflowInstanceStatus.WAITING_APPROVAL,
          currentStepOrder: firstStep.stepOrder,
          startedBy: actor.id,
          startedAt: now,
        }),
      );

      const stepInstances = await Promise.all(
        steps.map(async (step, index) => {
          const assigneeId = await this.resolveStepAssignee(file.workspaceId, step, actor.id);
          return manager.save(
            manager.create(WorkflowStepInstanceEntity, {
              workflowInstanceId: instance.id,
              workflowStepId: step.id,
              stepOrder: step.stepOrder,
              name: step.name,
              status:
                index === 0
                  ? WorkflowStepInstanceStatus.ACTIVE
                  : WorkflowStepInstanceStatus.PENDING,
              assigneeId,
              startedAt: index === 0 ? now : null,
              dueAt: index === 0 ? this.computeDueAt(now, step.deadlineHours) : null,
            }),
          );
        }),
      );
      const activeStep = stepInstances[0];
      version.status = FileVersionStatus.WAITING_APPROVAL;
      await manager.save(version);
      await this.recordAction(
        instance.id,
        activeStep.id,
        actor.id,
        ApprovalActionType.SUBMIT,
        body.comment ?? null,
        {},
        manager,
      );
      await this.documentLinksService.createForSource(
        actor,
        {
          workspaceId: instance.workspaceId,
          sourceType: 'workflow_instance',
          sourceId: instance.id,
          fileId: file.id,
          fileVersionId: version.id,
          linkType: 'primary',
          label: template.documentType ? `${template.documentType} approval` : 'Workflow document',
          metadataJson: {
            relation: 'workflow.primary_file',
            workflowTemplateId: template.id,
            workflowTemplateVersionId: templateVersion.id,
            workflowTemplateVersion: templateVersion.versionNumber,
            workflowTemplateName: template.name,
            documentType: template.documentType ?? null,
          },
        },
        manager,
      );
      await this.workflowTasksService.createWorkflowTask(
        {
          actorId: actor.id,
          workspaceId: instance.workspaceId,
          title: `Approve ${file.name}`,
          description: `Workflow approval step: ${activeStep.name}`,
          assigneeId: activeStep.assigneeId,
          dueDate: activeStep.dueAt,
          relatedFileId: instance.fileId,
          relatedFileVersionId: version.id,
          relatedWorkflowInstanceId: instance.id,
          relatedWorkflowStepId: activeStep.id,
          taskType: TaskType.APPROVAL,
          status: TaskStatus.WAITING_APPROVAL,
        },
        manager,
      );
      await this.eventPublisher.publish(
        createDomainEvent({
          key: 'workflow.started',
          workspaceId: instance.workspaceId,
          actorId: actor.id,
          resource: {
            workspaceId: instance.workspaceId,
            resourceType: 'FILE_VERSION',
            resourceId: version.id,
          },
          payload: {
            workflowInstanceId: instance.id,
            fileId: file.id,
            fileVersionId: version.id,
            templateId: template.id,
            status: instance.status,
            currentStepOrder: instance.currentStepOrder,
            updatedAt: instance.updatedAt?.toISOString?.() ?? new Date().toISOString(),
            audit: {
              action: 'workflow.submit',
              resourceType: 'workflow_instance',
              resourceId: instance.id,
              details: {
                fileId: file.id,
                fileVersionId: version.id,
                templateId: template.id,
                templateVersionId: templateVersion.id,
                templateVersion: templateVersion.versionNumber,
              },
            },
            notifications: activeStep.assigneeId
              ? [{
                  userId: activeStep.assigneeId,
                  type: 'workflow.pending_approval',
                  title: 'Workflow approval required',
                  message: file.name,
                  data: {
                    workflowInstanceId: instance.id,
                    workspaceId: instance.workspaceId,
                    fileId: file.id,
                    fileVersionId: version.id,
                  },
                }]
              : [],
            realtimeEvents: ['workflow.submitted'],
          },
        }),
        manager,
      );

      return {
        instanceId: instance.id,
        workspaceId: instance.workspaceId,
        fileId: file.id,
        fileVersionId: version.id,
        templateId: template.id,
        templateVersionId: templateVersion.id,
        templateVersion: templateVersion.versionNumber,
        assigneeId: activeStep.assigneeId,
        fileName: file.name,
      };
    });

    const instance = await this.instanceRepository.findOne({ where: { id: submitted.instanceId } });
    if (!instance)
      throw new NotFoundException({
        message: 'Workflow instance not found.',
        errorCode: 'WORKFLOW_INSTANCE_NOT_FOUND',
      });
    return this.serializeInstance(actor, instance, true);
  }

  async listInstances(
    actor: Actor,
    query: WorkflowInstanceQueryDto,
  ): Promise<PaginatedResult<Record<string, unknown>>> {
    if (!query.workspaceId) {
      return { items: [], total: 0, page: 1, limit: 0 };
    }
    await this.assertWorkspacePermission(actor, query.workspaceId, [Permission.VIEW]);
    const where: Record<string, unknown> = { workspaceId: query.workspaceId };
    if (query.status) where.status = query.status;
    if (query.fileId) where.fileId = query.fileId;

    const { page, limit, skip } = resolvePagination(query);
    const [instances, total] = await this.instanceRepository.findAndCount({
      where,
      order: { updatedAt: 'DESC' },
      skip,
      take: limit,
    });
    const visible = await this.filterVisible(actor, instances);
    let items = visible;
    if (query.assigneeId) {
      items = await this.filterByAssignee(visible, query.assigneeId);
    }
    return {
      items: await Promise.all(items.map((instance) => this.serializeInstance(actor, instance))),
      total,
      page,
      limit,
    };
  }

  async getInstance(actor: Actor, instanceId: string): Promise<Record<string, unknown>> {
    const instance = await this.instanceRepository.findOne({ where: { id: instanceId } });
    if (!instance)
      throw new NotFoundException({
        message: 'Workflow instance not found.',
        errorCode: 'WORKFLOW_INSTANCE_NOT_FOUND',
      });
    await this.assertInstanceView(actor, instance);
    return this.serializeInstance(actor, instance, true);
  }

  async listDocumentLinks(
    actor: Actor,
    instanceId: string,
  ): Promise<Array<Record<string, unknown>>> {
    const instance = await this.instanceRepository.findOne({ where: { id: instanceId } });
    if (!instance)
      throw new NotFoundException({
        message: 'Workflow instance not found.',
        errorCode: 'WORKFLOW_INSTANCE_NOT_FOUND',
      });
    await this.assertInstanceView(actor, instance);
    return this.documentLinksService.listForSource(
      actor,
      instance.workspaceId,
      'workflow_instance',
      instance.id,
    );
  }

  async addDocumentLink(
    actor: Actor,
    instanceId: string,
    body: CreateWorkspaceDocumentLinkDto,
  ): Promise<Record<string, unknown>> {
    const instance = await this.instanceRepository.findOne({ where: { id: instanceId } });
    if (!instance)
      throw new NotFoundException({
        message: 'Workflow instance not found.',
        errorCode: 'WORKFLOW_INSTANCE_NOT_FOUND',
      });
    await this.assertInstanceView(actor, instance);
    await this.assertWorkflowLinkManage(actor, instance);
    const link = await this.documentLinksService.createForSource(actor, {
      workspaceId: instance.workspaceId,
      sourceType: 'workflow_instance',
      sourceId: instance.id,
      fileId: body.fileId,
      fileVersionId: body.fileVersionId,
      linkType: body.linkType,
      label: body.label,
      metadataJson: body.metadataJson,
    });
    await this.audit(
      'workflow.document_link.create',
      actor,
      instance.workspaceId,
      'workflow_instance',
      instance.id,
      {
        linkId: link.id,
        fileId: body.fileId,
        linkType: body.linkType ?? 'reference',
      },
    );
    this.emitWorkflowEvent('workflow.document_link.created', instance);
    return link;
  }

  async deleteDocumentLink(actor: Actor, instanceId: string, linkId: string): Promise<void> {
    const instance = await this.instanceRepository.findOne({ where: { id: instanceId } });
    if (!instance)
      throw new NotFoundException({
        message: 'Workflow instance not found.',
        errorCode: 'WORKFLOW_INSTANCE_NOT_FOUND',
      });
    await this.assertInstanceView(actor, instance);
    await this.assertWorkflowLinkManage(actor, instance);
    await this.documentLinksService.deleteFromSource(
      actor,
      instance.workspaceId,
      'workflow_instance',
      instance.id,
      linkId,
    );
    await this.audit(
      'workflow.document_link.delete',
      actor,
      instance.workspaceId,
      'workflow_instance',
      instance.id,
      { linkId },
    );
    this.emitWorkflowEvent('workflow.document_link.deleted', instance);
  }

  async approve(
    actor: Actor,
    instanceId: string,
    body: WorkflowActionDto,
  ): Promise<Record<string, unknown>> {
    return this.dataSource.transaction(async (manager) => {
      const instance = await manager.findOne(WorkflowInstanceEntity, { where: { id: instanceId } });
      if (!instance)
        throw new NotFoundException({
          message: 'Workflow instance not found.',
          errorCode: 'WORKFLOW_INSTANCE_NOT_FOUND',
        });
      if (
        ![WorkflowInstanceStatus.WAITING_APPROVAL, WorkflowInstanceStatus.RUNNING].includes(
          instance.status,
        )
      ) {
        throw new BadRequestException({
          message: 'Workflow is not waiting for approval.',
          errorCode: 'WORKFLOW_NOT_WAITING_APPROVAL',
        });
      }
      const activeStep = await manager.findOne(WorkflowStepInstanceEntity, {
        where: { workflowInstanceId: instance.id, status: WorkflowStepInstanceStatus.ACTIVE },
        order: { stepOrder: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!activeStep)
        throw new NotFoundException({
          message: 'Active workflow step not found.',
          errorCode: 'WORKFLOW_ACTIVE_STEP_NOT_FOUND',
        });
      await this.assertCanActOnStep(actor, instance, activeStep);
      activeStep.status = WorkflowStepInstanceStatus.APPROVED;
      activeStep.completedAt = new Date();
      await manager.save(activeStep);
      const actionEntity = manager.create(ApprovalActionEntity, {
        workflowInstanceId: instance.id,
        stepInstanceId: activeStep.id,
        actorId: actor.id,
        action: ApprovalActionType.APPROVE,
        comment: body.comment ?? null,
        metadata: {},
      });
      await manager.save(actionEntity);
      await this.workflowTasksService.markWorkflowTasks(
        actor.id,
        instance.id,
        TaskStatus.DONE,
        activeStep.id,
        manager,
      );
      await this.advanceAfterApproval(manager, actor, instance, activeStep);
      const refreshed = await manager.findOne(WorkflowInstanceEntity, {
        where: { id: instance.id },
      });
      if (refreshed?.status !== WorkflowInstanceStatus.APPROVED) {
        await this.audit(
          'workflow.approve',
          actor,
          instance.workspaceId,
          'workflow_instance',
          instance.id,
          { stepInstanceId: activeStep.id },
          manager,
        );
        this.emitWorkflowEvent('workflow.approved_step', refreshed!);
      }
      return this.serializeInstance(actor, refreshed!, true);
    });
  }

  async reject(
    actor: Actor,
    instanceId: string,
    body: WorkflowActionDto,
  ): Promise<Record<string, unknown>> {
    return this.dataSource.transaction(async (manager) => {
      const instance = await manager.findOne(WorkflowInstanceEntity, { where: { id: instanceId } });
      if (!instance)
        throw new NotFoundException({
          message: 'Workflow instance not found.',
          errorCode: 'WORKFLOW_INSTANCE_NOT_FOUND',
        });
      if (
        ![WorkflowInstanceStatus.WAITING_APPROVAL, WorkflowInstanceStatus.RUNNING].includes(
          instance.status,
        )
      ) {
        throw new BadRequestException({
          message: 'Workflow is not waiting for approval.',
          errorCode: 'WORKFLOW_NOT_WAITING_APPROVAL',
        });
      }
      const activeStep = await manager.findOne(WorkflowStepInstanceEntity, {
        where: { workflowInstanceId: instance.id, status: WorkflowStepInstanceStatus.ACTIVE },
        order: { stepOrder: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!activeStep)
        throw new NotFoundException({
          message: 'Active workflow step not found.',
          errorCode: 'WORKFLOW_ACTIVE_STEP_NOT_FOUND',
        });
      await this.assertCanActOnStep(actor, instance, activeStep);
      const step = await this.resolveInstanceStepDefinition(manager, instance, activeStep);
      if (!step || !step.allowReject) {
        throw new ForbiddenException({
          message: 'Reject is disabled for this workflow step.',
          errorCode: 'WORKFLOW_REJECT_DISABLED',
        });
      }
      activeStep.status = WorkflowStepInstanceStatus.REJECTED;
      activeStep.completedAt = new Date();
      await manager.save(activeStep);
      instance.status = WorkflowInstanceStatus.REJECTED;
      instance.completedAt = new Date();
      await manager.save(instance);
      await this.eventPublisher.publish(
        createDomainEvent({
          key: 'workflow.rejected',
          workspaceId: instance.workspaceId,
          actorId: actor.id,
          resource: {
            workspaceId: instance.workspaceId,
            resourceType: 'FILE_VERSION',
            resourceId: instance.fileVersionId,
          },
          payload: {
            workflowInstanceId: instance.id,
            fileId: instance.fileId,
            fileVersionId: instance.fileVersionId,
            status: instance.status,
            currentStepOrder: instance.currentStepOrder,
            updatedAt: instance.updatedAt?.toISOString?.() ?? new Date().toISOString(),
            audit: {
              action: 'workflow.reject',
              resourceType: 'workflow_instance',
              resourceId: instance.id,
              details: { stepInstanceId: activeStep.id },
            },
            notifications: instance.startedBy
              ? [{
                  userId: instance.startedBy,
                  type: 'workflow.rejected',
                  title: 'Workflow rejected',
                  message: 'Your document workflow was rejected.',
                  data: {
                    workflowInstanceId: instance.id,
                    workspaceId: instance.workspaceId,
                    fileId: instance.fileId,
                    fileVersionId: instance.fileVersionId,
                  },
                }]
              : [],
          },
        }),
        manager,
      );
      await manager.update(
        FileVersionEntity,
        { id: instance.fileVersionId },
        { status: FileVersionStatus.REJECTED },
      );
      const actionEntity = manager.create(ApprovalActionEntity, {
        workflowInstanceId: instance.id,
        stepInstanceId: activeStep.id,
        actorId: actor.id,
        action: ApprovalActionType.REJECT,
        comment: body.comment ?? null,
        metadata: {},
      });
      await manager.save(actionEntity);
      await this.workflowTasksService.markWorkflowTasks(
        actor.id,
        instance.id,
        TaskStatus.REJECTED,
        activeStep.id,
        manager,
      );
      await this.workflowTasksService.cancelPendingWorkflowTasks(actor.id, instance.id, manager);
      return this.serializeInstance(actor, instance, true);
    });
  }

  async requestChanges(
    actor: Actor,
    instanceId: string,
    body: WorkflowActionDto,
  ): Promise<Record<string, unknown>> {
    return this.dataSource.transaction(async (manager) => {
      const instance = await manager.findOne(WorkflowInstanceEntity, { where: { id: instanceId } });
      if (!instance)
        throw new NotFoundException({
          message: 'Workflow instance not found.',
          errorCode: 'WORKFLOW_INSTANCE_NOT_FOUND',
        });
      if (
        ![WorkflowInstanceStatus.WAITING_APPROVAL, WorkflowInstanceStatus.RUNNING].includes(
          instance.status,
        )
      ) {
        throw new BadRequestException({
          message: 'Workflow is not waiting for approval.',
          errorCode: 'WORKFLOW_NOT_WAITING_APPROVAL',
        });
      }
      const activeStep = await manager.findOne(WorkflowStepInstanceEntity, {
        where: { workflowInstanceId: instance.id, status: WorkflowStepInstanceStatus.ACTIVE },
        order: { stepOrder: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!activeStep)
        throw new NotFoundException({
          message: 'Active workflow step not found.',
          errorCode: 'WORKFLOW_ACTIVE_STEP_NOT_FOUND',
        });
      await this.assertCanActOnStep(actor, instance, activeStep);
      const step = await this.resolveInstanceStepDefinition(manager, instance, activeStep);
      if (!step || !step.allowRequestChanges) {
        throw new ForbiddenException({
          message: 'Request changes is disabled for this workflow step.',
          errorCode: 'WORKFLOW_REQUEST_CHANGES_DISABLED',
        });
      }
      activeStep.status = WorkflowStepInstanceStatus.CHANGES_REQUESTED;
      activeStep.completedAt = new Date();
      await manager.save(activeStep);
      instance.status = WorkflowInstanceStatus.WAITING_CHANGES;
      await manager.save(instance);
      await manager.update(
        FileVersionEntity,
        { id: instance.fileVersionId },
        { status: FileVersionStatus.CHANGES_REQUESTED },
      );
      const actionEntity = manager.create(ApprovalActionEntity, {
        workflowInstanceId: instance.id,
        stepInstanceId: activeStep.id,
        actorId: actor.id,
        action: ApprovalActionType.REQUEST_CHANGES,
        comment: body.comment ?? null,
        metadata: {},
      });
      await manager.save(actionEntity);
      await this.workflowTasksService.markWorkflowTasks(
        actor.id,
        instance.id,
        TaskStatus.NEEDS_CHANGES,
        activeStep.id,
        manager,
      );
      await this.workflowTasksService.createWorkflowTask(
        {
          actorId: actor.id,
          workspaceId: instance.workspaceId,
          title: 'Update document for requested workflow changes',
          description: body.comment ?? 'Reviewer requested document changes.',
          assigneeId: instance.startedBy,
          relatedFileId: instance.fileId,
          relatedFileVersionId: instance.fileVersionId,
          relatedWorkflowInstanceId: instance.id,
          relatedWorkflowStepId: activeStep.id,
          taskType: TaskType.DOCUMENT_UPDATE,
          status: TaskStatus.NEEDS_CHANGES,
        },
        manager,
      );
      await this.audit(
        'workflow.request_changes',
        actor,
        instance.workspaceId,
        'workflow_instance',
        instance.id,
        {
          stepInstanceId: activeStep.id,
        },
        manager,
      );
      await this.notify(
        instance.startedBy,
        'workflow.request_changes',
        'Workflow changes requested',
        'A reviewer requested document changes.',
        instance,
      );
      this.emitWorkflowEvent('workflow.changes_requested', instance);
      return this.serializeInstance(actor, instance, true);
    });
  }

  async cancel(
    actor: Actor,
    instanceId: string,
    body: WorkflowActionDto,
  ): Promise<Record<string, unknown>> {
    return this.dataSource.transaction(async (manager) => {
      const instance = await manager.findOne(WorkflowInstanceEntity, { where: { id: instanceId } });
      if (!instance)
        throw new NotFoundException({
          message: 'Workflow instance not found.',
          errorCode: 'WORKFLOW_INSTANCE_NOT_FOUND',
        });
      const canCancel =
        instance.startedBy === actor.id ||
        (await this.workspaceAccessService.hasEffectivePermissions(
          actor.id,
          instance.workspaceId,
          [Permission.WORKFLOW_MANAGE],
          {
            type: ShareResourceType.FILE,
            id: instance.fileId,
          },
        ));
      if (!canCancel) {
        throw new ForbiddenException({
          message: 'You cannot cancel this workflow.',
          errorCode: 'WORKFLOW_CANCEL_FORBIDDEN',
        });
      }
      instance.status = WorkflowInstanceStatus.CANCELLED;
      instance.cancelledAt = new Date();
      await manager.save(instance);
      await manager.update(
        FileVersionEntity,
        { id: instance.fileVersionId },
        { status: FileVersionStatus.DRAFT },
      );
      const actionEntity = manager.create(ApprovalActionEntity, {
        workflowInstanceId: instance.id,
        stepInstanceId: null,
        actorId: actor.id,
        action: ApprovalActionType.CANCEL,
        comment: body.comment ?? null,
        metadata: {},
      });
      await manager.save(actionEntity);
      await this.workflowTasksService.cancelPendingWorkflowTasks(actor.id, instance.id, manager);
      await this.audit(
        'workflow.cancel',
        actor,
        instance.workspaceId,
        'workflow_instance',
        instance.id,
        {},
        manager,
      );
      this.emitWorkflowEvent('workflow.cancelled', instance);
      return this.serializeInstance(actor, instance, true);
    });
  }

  async resubmit(
    actor: Actor,
    instanceId: string,
    body: WorkflowActionDto,
  ): Promise<Record<string, unknown>> {
    return this.dataSource.transaction(async (manager) => {
      const instance = await manager.findOne(WorkflowInstanceEntity, { where: { id: instanceId } });
      if (!instance)
        throw new NotFoundException({
          message: 'Workflow instance not found.',
          errorCode: 'WORKFLOW_INSTANCE_NOT_FOUND',
        });
      if (instance.status !== WorkflowInstanceStatus.WAITING_CHANGES) {
        throw new BadRequestException({
          message: 'Workflow is not waiting for requested changes.',
          errorCode: 'WORKFLOW_NOT_WAITING_CHANGES',
        });
      }
      const canResubmit =
        instance.startedBy === actor.id ||
        (await this.workspaceAccessService.hasEffectivePermissions(
          actor.id,
          instance.workspaceId,
          [Permission.EDIT],
          {
            type: ShareResourceType.FILE,
            id: instance.fileId,
          },
        ));
      if (!canResubmit) {
        throw new ForbiddenException({
          message: 'You cannot resubmit this workflow.',
          errorCode: 'WORKFLOW_RESUBMIT_FORBIDDEN',
        });
      }
      const file = await manager.findOne(FileEntity, {
        where: { id: instance.fileId, isDeleted: false },
      });
      if (!file)
        throw new NotFoundException({ message: 'File not found.', errorCode: 'FILE_NOT_FOUND' });
      if (!isAvailableAntivirusScanStatus(file.antivirusScanStatus)) {
        throw new ForbiddenException({
          message: 'File must have a clean antivirus scan before workflow resubmission.',
          errorCode: 'WORKFLOW_FILE_NOT_CLEAN',
        });
      }
      const changeStep = await manager.findOne(WorkflowStepInstanceEntity, {
        where: {
          workflowInstanceId: instance.id,
          status: WorkflowStepInstanceStatus.CHANGES_REQUESTED,
        },
        order: { stepOrder: 'DESC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!changeStep) {
        throw new NotFoundException({
          message: 'No change-requested workflow step found.',
          errorCode: 'WORKFLOW_CHANGE_STEP_NOT_FOUND',
        });
      }
      const templateStep = await this.resolveInstanceStepDefinition(manager, instance, changeStep);
      if (!templateStep)
        throw new NotFoundException({
          message: 'Workflow step not found.',
          errorCode: 'WORKFLOW_STEP_NOT_FOUND',
        });
      const now = new Date();
      await this.workflowTasksService.markWorkflowTasks(
        actor.id,
        instance.id,
        TaskStatus.DONE,
        changeStep.id,
        manager,
      );
      changeStep.status = WorkflowStepInstanceStatus.ACTIVE;
      changeStep.startedAt = now;
      changeStep.completedAt = null;
      changeStep.dueAt = this.computeDueAt(now, templateStep.deadlineHours);
      if (!changeStep.assigneeId) {
        changeStep.assigneeId = await this.resolveStepAssignee(
          instance.workspaceId,
          templateStep,
          instance.startedBy,
        );
      }
      await manager.save(changeStep);
      instance.status = WorkflowInstanceStatus.WAITING_APPROVAL;
      instance.currentStepOrder = changeStep.stepOrder;
      instance.completedAt = null;
      instance.cancelledAt = null;
      await manager.save(instance);
      await manager.update(
        FileVersionEntity,
        { id: instance.fileVersionId },
        { status: FileVersionStatus.WAITING_APPROVAL },
      );
      const actionEntity = manager.create(ApprovalActionEntity, {
        workflowInstanceId: instance.id,
        stepInstanceId: changeStep.id,
        actorId: actor.id,
        action: ApprovalActionType.RESUBMIT,
        comment: body.comment ?? null,
        metadata: { resubmittedAt: now.toISOString() },
      });
      await manager.save(actionEntity);
      const version = await manager.findOne(FileVersionEntity, {
        where: { id: instance.fileVersionId },
      });
      if (version) {
        const fileForTask = await manager.findOne(FileEntity, {
          where: { id: instance.fileId, isDeleted: false },
        });
        if (fileForTask) {
          await this.workflowTasksService.createWorkflowTask(
            {
              actorId: actor.id,
              workspaceId: instance.workspaceId,
              title: `Approve ${fileForTask.name}`,
              description: `Workflow approval step: ${changeStep.name}`,
              assigneeId: changeStep.assigneeId,
              dueDate: changeStep.dueAt,
              relatedFileId: instance.fileId,
              relatedFileVersionId: version.id,
              relatedWorkflowInstanceId: instance.id,
              relatedWorkflowStepId: changeStep.id,
              taskType: TaskType.APPROVAL,
              status: TaskStatus.WAITING_APPROVAL,
            },
            manager,
          );
        }
      }
      await this.audit(
        'workflow.resubmit',
        actor,
        instance.workspaceId,
        'workflow_instance',
        instance.id,
        {
          stepInstanceId: changeStep.id,
        },
        manager,
      );
      await this.notify(
        changeStep.assigneeId,
        'workflow.resubmitted',
        'Workflow resubmitted',
        file.name,
        instance,
      );
      const refreshed = await manager.findOne(WorkflowInstanceEntity, {
        where: { id: instance.id },
      });
      this.emitWorkflowEvent('workflow.resubmitted', refreshed!);
      return this.serializeInstance(actor, refreshed!, true);
    });
  }

  async remind(
    actor: Actor,
    instanceId: string,
    body: WorkflowActionDto,
  ): Promise<Record<string, unknown>> {
    const instance = await this.instanceRepository.findOne({ where: { id: instanceId } });
    if (!instance)
      throw new NotFoundException({
        message: 'Workflow instance not found.',
        errorCode: 'WORKFLOW_INSTANCE_NOT_FOUND',
      });
    if (
      ![WorkflowInstanceStatus.WAITING_APPROVAL, WorkflowInstanceStatus.RUNNING].includes(
        instance.status,
      )
    ) {
      throw new BadRequestException({
        message: 'Workflow is not waiting for approval.',
        errorCode: 'WORKFLOW_NOT_WAITING_APPROVAL',
      });
    }
    const activeStep = await this.stepInstanceRepository.findOne({
      where: { workflowInstanceId: instance.id, status: WorkflowStepInstanceStatus.ACTIVE },
      order: { stepOrder: 'ASC' },
    });
    if (!activeStep)
      throw new NotFoundException({
        message: 'Active workflow step not found.',
        errorCode: 'WORKFLOW_ACTIVE_STEP_NOT_FOUND',
      });
    const canRemind =
      instance.startedBy === actor.id ||
      activeStep.assigneeId === actor.id ||
      (await this.workspaceAccessService.hasEffectivePermissions(
        actor.id,
        instance.workspaceId,
        [Permission.WORKFLOW_MANAGE],
        {
          type: ShareResourceType.FILE,
          id: instance.fileId,
        },
      ));
    if (!canRemind) {
      throw new ForbiddenException({
        message: 'You cannot send workflow reminders.',
        errorCode: 'WORKFLOW_REMIND_FORBIDDEN',
      });
    }
    await this.sendWorkflowReminder(instance, activeStep, actor.id, body.comment ?? null, false);
    this.emitWorkflowEvent('workflow.reminded', instance);
    return this.serializeInstance(actor, instance, true);
  }

  async delegate(
    actor: Actor,
    instanceId: string,
    body: DelegateWorkflowDto,
  ): Promise<Record<string, unknown>> {
    return this.dataSource.transaction(async (manager) => {
      const instance = await manager.findOne(WorkflowInstanceEntity, { where: { id: instanceId } });
      if (!instance)
        throw new NotFoundException({
          message: 'Workflow instance not found.',
          errorCode: 'WORKFLOW_INSTANCE_NOT_FOUND',
        });
      if (
        ![WorkflowInstanceStatus.WAITING_APPROVAL, WorkflowInstanceStatus.RUNNING].includes(
          instance.status,
        )
      ) {
        throw new BadRequestException({
          message: 'Workflow is not waiting for approval.',
          errorCode: 'WORKFLOW_NOT_WAITING_APPROVAL',
        });
      }
      const activeStep = await manager.findOne(WorkflowStepInstanceEntity, {
        where: { workflowInstanceId: instance.id, status: WorkflowStepInstanceStatus.ACTIVE },
        order: { stepOrder: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!activeStep)
        throw new NotFoundException({
          message: 'Active workflow step not found.',
          errorCode: 'WORKFLOW_ACTIVE_STEP_NOT_FOUND',
        });
      await this.assertCanActOnStep(actor, instance, activeStep);
      const step = await this.resolveInstanceStepDefinition(manager, instance, activeStep);
      if (!step || !step.allowDelegate) {
        throw new ForbiddenException({
          message: 'Delegate is disabled for this workflow step.',
          errorCode: 'WORKFLOW_DELEGATE_DISABLED',
        });
      }
      await this.assertWorkspaceUsers(instance.workspaceId, [body.assigneeId]);
      const previousAssigneeId = activeStep.assigneeId;
      activeStep.assigneeId = body.assigneeId;
      await manager.save(activeStep);
      await this.workflowTasksService.reassignWorkflowStepTasks(
        actor.id,
        instance.id,
        activeStep.id,
        body.assigneeId,
        manager,
      );
      const actionEntity = manager.create(ApprovalActionEntity, {
        workflowInstanceId: instance.id,
        stepInstanceId: activeStep.id,
        actorId: actor.id,
        action: ApprovalActionType.DELEGATE,
        comment: body.comment ?? null,
        metadata: { previousAssigneeId, assigneeId: body.assigneeId },
      });
      await manager.save(actionEntity);
      await this.audit(
        'workflow.delegate',
        actor,
        instance.workspaceId,
        'workflow_instance',
        instance.id,
        {
          previousAssigneeId,
          assigneeId: body.assigneeId,
        },
        manager,
      );
      await this.notify(
        body.assigneeId,
        'workflow.delegated',
        'Workflow approval delegated',
        'A workflow approval was delegated to you.',
        instance,
      );
      this.emitWorkflowEvent('workflow.delegated', instance);
      return this.serializeInstance(actor, instance, true);
    });
  }

  async applyApprovalTaskAction(
    actor: Actor,
    task: TaskEntity,
    action: WorkflowTaskAction,
  ): Promise<void> {
    if (!task.relatedWorkflowInstanceId || !task.relatedWorkflowStepId) return;
    const instance = await this.instanceRepository.findOne({
      where: { id: task.relatedWorkflowInstanceId },
    });
    if (!instance) return;
    if (
      ![WorkflowInstanceStatus.WAITING_APPROVAL, WorkflowInstanceStatus.RUNNING].includes(
        instance.status,
      )
    )
      return;
    const step = await this.stepInstanceRepository.findOne({
      where: { workflowInstanceId: instance.id, status: WorkflowStepInstanceStatus.ACTIVE },
      order: { stepOrder: 'ASC' },
    });
    if (!step || step.id !== task.relatedWorkflowStepId) return;
    if (action === 'approve') {
      await this.approve(actor, instance.id, { comment: 'Approved from approval task.' });
    } else if (action === 'reject') {
      await this.reject(actor, instance.id, { comment: 'Rejected from approval task.' });
    } else {
      await this.requestChanges(actor, instance.id, {
        comment: 'Changes requested from approval task.',
      });
    }
  }

  @Cron('*/10 * * * *')
  async remindOverdueApprovalSteps(): Promise<void> {
    const overdueSteps = await this.stepInstanceRepository.find({
      where: {
        status: WorkflowStepInstanceStatus.ACTIVE,
        dueAt: LessThan(new Date()),
      },
      take: 100,
    });

    for (const step of overdueSteps) {
      try {
        await this.dataSource.transaction(async (manager) => {
          const lockedStep = await manager.findOne(WorkflowStepInstanceEntity, {
            where: {
              id: step.id,
              status: WorkflowStepInstanceStatus.ACTIVE,
            },
            lock: { mode: 'pessimistic_write' },
          });
          if (!lockedStep) {
            return;
          }
          const instance = await manager.findOne(WorkflowInstanceEntity, {
            where: { id: lockedStep.workflowInstanceId },
          });
          if (
            !instance ||
            ![WorkflowInstanceStatus.WAITING_APPROVAL, WorkflowInstanceStatus.RUNNING].includes(
              instance.status,
            )
          ) {
            return;
          }
          const alreadyReminded = await manager.count(ApprovalActionEntity, {
            where: {
              workflowInstanceId: instance.id,
              stepInstanceId: lockedStep.id,
              action: ApprovalActionType.REMIND,
            },
          });
          if (alreadyReminded > 0) {
            return;
          }
          await this.workflowTasksService.markWorkflowTasks(
            instance.startedBy,
            instance.id,
            TaskStatus.OVERDUE,
            lockedStep.id,
            manager,
          );
          await this.sendWorkflowReminder(
            instance,
            lockedStep,
            instance.startedBy,
            'Approval step is overdue.',
            true,
            manager,
          );
        });
      } catch (error) {
        if (!this.isUniqueViolation(error)) {
          this.logger.warn(
            `Failed to send workflow deadline reminder: ${error instanceof Error ? error.message : 'unknown error'}`,
          );
        }
      }
    }
  }

  private async advanceAfterApproval(
    manager: EntityManager,
    actor: Actor,
    instance: WorkflowInstanceEntity,
    approvedStep: WorkflowStepInstanceEntity,
  ): Promise<void> {
    const nextStep = await manager.findOne(WorkflowStepInstanceEntity, {
      where: { workflowInstanceId: instance.id, status: WorkflowStepInstanceStatus.PENDING },
      order: { stepOrder: 'ASC' },
    });
    if (!nextStep) {
      instance.status = WorkflowInstanceStatus.APPROVED;
      instance.currentStepOrder = null;
      instance.completedAt = new Date();
      await manager.save(instance);
      await this.eventPublisher.publish(
        createDomainEvent({
          key: 'workflow.approved',
          workspaceId: instance.workspaceId,
          actorId: actor.id,
          resource: {
            workspaceId: instance.workspaceId,
            resourceType: 'FILE_VERSION',
            resourceId: instance.fileVersionId,
          },
          payload: {
            workflowInstanceId: instance.id,
            fileId: instance.fileId,
            fileVersionId: instance.fileVersionId,
            status: instance.status,
            currentStepOrder: instance.currentStepOrder,
            updatedAt: instance.updatedAt?.toISOString?.() ?? new Date().toISOString(),
            audit: {
              action: 'workflow.approve',
              resourceType: 'workflow_instance',
              resourceId: instance.id,
              details: { stepInstanceId: approvedStep.id },
            },
            notifications: instance.startedBy
              ? [{
                  userId: instance.startedBy,
                  type: 'workflow.approved',
                  title: 'Workflow approved',
                  message: 'Your document workflow was approved.',
                  data: {
                    workflowInstanceId: instance.id,
                    workspaceId: instance.workspaceId,
                    fileId: instance.fileId,
                    fileVersionId: instance.fileVersionId,
                  },
                }]
              : [],
            realtimeEvents: ['workflow.approved_step'],
          },
        }),
        manager,
      );
      await manager.update(
        FileVersionEntity,
        { id: instance.fileVersionId },
        { status: FileVersionStatus.APPROVED },
      );
      await this.workflowTasksService.cancelPendingWorkflowTasks(actor.id, instance.id, manager);
      return;
    }
    nextStep.status = WorkflowStepInstanceStatus.ACTIVE;
    nextStep.startedAt = new Date();
    const step = await this.resolveInstanceStepDefinition(manager, instance, nextStep);
    nextStep.dueAt = this.computeDueAt(nextStep.startedAt!, step?.deadlineHours ?? null);
    if (!nextStep.assigneeId && step) {
      nextStep.assigneeId = await this.resolveStepAssignee(
        instance.workspaceId,
        step,
        instance.startedBy,
      );
    }
    await manager.save(nextStep);
    instance.status = WorkflowInstanceStatus.WAITING_APPROVAL;
    instance.currentStepOrder = nextStep.stepOrder;
    await manager.save(instance);
    const version = await manager.findOne(FileVersionEntity, {
      where: { id: instance.fileVersionId },
    });
    if (version) {
      const file = await manager.findOne(FileEntity, {
        where: { id: instance.fileId, isDeleted: false },
      });
      if (file) {
        await this.workflowTasksService.createWorkflowTask(
          {
            actorId: actor.id,
            workspaceId: instance.workspaceId,
            title: `Approve ${file.name}`,
            description: `Workflow approval step: ${nextStep.name}`,
            assigneeId: nextStep.assigneeId,
            dueDate: nextStep.dueAt,
            relatedFileId: instance.fileId,
            relatedFileVersionId: version.id,
            relatedWorkflowInstanceId: instance.id,
            relatedWorkflowStepId: nextStep.id,
            taskType: TaskType.APPROVAL,
            status: TaskStatus.WAITING_APPROVAL,
          },
          manager,
        );
      }
    }
    await this.notify(
      nextStep.assigneeId,
      'workflow.pending_approval',
      'Workflow approval required',
      'A document is waiting for your approval.',
      instance,
    );
    await this.audit(
      'workflow.advance',
      actor,
      instance.workspaceId,
      'workflow_instance',
      instance.id,
      {
        fromStepInstanceId: approvedStep.id,
        toStepInstanceId: nextStep.id,
      },
      manager,
    );
    this.emitWorkflowEvent('workflow.advanced', instance);
  }

  private validateSteps(steps: WorkflowStepDto[]): void {
    if (!steps.length) {
      throw new BadRequestException({
        message: 'Workflow template must contain at least one step.',
        errorCode: 'WORKFLOW_STEPS_REQUIRED',
      });
    }
    const orders = new Set<number>();
    for (const step of steps) {
      if (orders.has(step.stepOrder)) {
        throw new BadRequestException({
          message: 'Workflow step orders must be unique.',
          errorCode: 'WORKFLOW_STEP_ORDER_DUPLICATE',
        });
      }
      orders.add(step.stepOrder);
    }
  }

  private async replaceTemplateSteps(
    templateId: string,
    steps: WorkflowStepDto[],
    manager?: EntityManager,
  ): Promise<WorkflowStepEntity[]> {
    const stepRepository = manager?.getRepository(WorkflowStepEntity) ?? this.stepRepository;
    await stepRepository.delete({ workflowTemplateId: templateId });
    return stepRepository.save(
      [...steps]
        .sort((a, b) => a.stepOrder - b.stepOrder)
        .map((step) =>
          stepRepository.create({
            workflowTemplateId: templateId,
            stepOrder: step.stepOrder,
            name: step.name.trim(),
            description: step.description?.trim() ?? '',
            approvalMode: step.approvalMode ?? undefined,
            assigneeType: step.assigneeType,
            assigneeValue: step.assigneeValue.trim(),
            deadlineHours: step.deadlineHours ?? null,
            allowReject: step.allowReject ?? true,
            allowRequestChanges: step.allowRequestChanges ?? true,
            allowDelegate: step.allowDelegate ?? false,
          }),
        ),
    );
  }

  private hasTemplateDefinitionChange(body: UpdateWorkflowTemplateDto): boolean {
    return (
      body.name !== undefined ||
      body.description !== undefined ||
      body.documentType !== undefined ||
      body.steps !== undefined
    );
  }

  private async ensureCurrentTemplateVersion(
    manager: EntityManager,
    template: WorkflowTemplateEntity,
    steps: WorkflowStepEntity[],
  ): Promise<WorkflowTemplateVersionEntity> {
    const versionNumber = Math.max(1, template.currentVersion || 1);
    const existing = await manager.findOne(WorkflowTemplateVersionEntity, {
      where: { workflowTemplateId: template.id, versionNumber },
    });
    if (existing) return existing;
    return this.createTemplateVersion(manager, template, versionNumber, steps, template.createdBy);
  }

  private async createTemplateVersion(
    manager: EntityManager,
    template: WorkflowTemplateEntity,
    versionNumber: number,
    steps: WorkflowStepEntity[],
    actorId: string,
  ): Promise<WorkflowTemplateVersionEntity> {
    const repository = manager.getRepository(WorkflowTemplateVersionEntity);
    const snapshot = createWorkflowTemplateVersionSnapshot(template, versionNumber, steps);
    return repository.save(
      repository.create({
        workflowTemplateId: template.id,
        versionNumber,
        snapshot,
        createdBy: actorId,
      }),
    );
  }

  private async resolveInstanceStepDefinition(
    manager: EntityManager,
    instance: WorkflowInstanceEntity,
    stepInstance: WorkflowStepInstanceEntity,
  ): Promise<WorkflowStepDefinition | null> {
    const templateVersion = instance.workflowTemplateVersionId
      ? await manager.findOne(WorkflowTemplateVersionEntity, {
          where: { id: instance.workflowTemplateVersionId },
        })
      : await manager.findOne(WorkflowTemplateVersionEntity, {
          where: { workflowTemplateId: instance.workflowTemplateId, versionNumber: 1 },
        });
    if (templateVersion) {
      const snapshotStep = findWorkflowTemplateVersionStep(
        templateVersion.snapshot,
        stepInstance.workflowStepId,
        stepInstance.stepOrder,
      );
      if (snapshotStep) return snapshotStep;
    }
    if (!stepInstance.workflowStepId) return null;
    return manager.findOne(WorkflowStepEntity, { where: { id: stepInstance.workflowStepId } });
  }

  private async assertStepAssignees(workspaceId: string, steps: WorkflowStepDto[]): Promise<void> {
    await Promise.all(steps.map((step) => this.resolveStepAssignee(workspaceId, step, null)));
  }

  private async resolveStepAssignee(
    workspaceId: string,
    step: Pick<WorkflowStepDefinition | WorkflowStepDto, 'assigneeType' | 'assigneeValue'>,
    submitterId: string | null,
  ): Promise<string> {
    if (step.assigneeType === WorkflowAssigneeType.USER) {
      await this.assertWorkspaceUsers(workspaceId, [step.assigneeValue]);
      return step.assigneeValue;
    }
    if (
      step.assigneeType === WorkflowAssigneeType.DYNAMIC &&
      step.assigneeValue === 'submitter' &&
      submitterId
    ) {
      await this.assertWorkspaceUsers(workspaceId, [submitterId]);
      return submitterId;
    }
    if (
      step.assigneeType === WorkflowAssigneeType.ROLE ||
      step.assigneeType === WorkflowAssigneeType.WORKSPACE_ROLE
    ) {
      const role = step.assigneeValue as WorkspaceRole;
      const member = await this.membershipRepository.findOne({
        where: { workspaceId, role },
        order: { createdAt: 'ASC' },
      });
      if (!member) {
        throw new BadRequestException({
          message: `No workspace member found for workflow assignee role ${step.assigneeValue}.`,
          errorCode: 'WORKFLOW_ROLE_ASSIGNEE_NOT_FOUND',
        });
      }
      return member.userId;
    }
    throw new BadRequestException({
      message: `Workflow assignee type ${step.assigneeType} is not supported in the current production phase.`,
      errorCode: 'WORKFLOW_ASSIGNEE_UNSUPPORTED',
    });
  }

  private computeDueAt(startedAt: Date, deadlineHours: number | null): Date | null {
    if (!deadlineHours) return null;
    return new Date(startedAt.getTime() + deadlineHours * 60 * 60 * 1000);
  }

  private isUniqueViolation(error: unknown): boolean {
    const candidate = error as { code?: unknown; driverError?: { code?: unknown } };
    return candidate.code === '23505' || candidate.driverError?.code === '23505';
  }

  private async assertCanActOnStep(
    actor: Actor,
    instance: WorkflowInstanceEntity,
    step: WorkflowStepInstanceEntity,
  ): Promise<void> {
    const isAssigned = step.assigneeId === actor.id;
    const hasApproveRole = await this.workspaceAccessService.hasEffectivePermissions(
      actor.id,
      instance.workspaceId,
      [Permission.APPROVE],
      { type: ShareResourceType.FILE, id: instance.fileId },
    );
    if (!isAssigned && !hasApproveRole) {
      throw new ForbiddenException({
        message:
          'Only the assigned approver or an approval-capable workspace role can act on this workflow step.',
        errorCode: 'WORKFLOW_APPROVAL_FORBIDDEN',
      });
    }
  }

  private async assertInstanceView(actor: Actor, instance: WorkflowInstanceEntity): Promise<void> {
    await this.assertWorkspacePermission(actor, instance.workspaceId, [Permission.VIEW], {
      type: ShareResourceType.FILE,
      id: instance.fileId,
    });
  }

  private async assertWorkflowLinkManage(
    actor: Actor,
    instance: WorkflowInstanceEntity,
  ): Promise<void> {
    if (instance.startedBy === actor.id) return;
    const activeStep = await this.stepInstanceRepository.findOne({
      where: { workflowInstanceId: instance.id, status: WorkflowStepInstanceStatus.ACTIVE },
      order: { stepOrder: 'ASC' },
    });
    if (activeStep?.assigneeId === actor.id) return;
    await this.assertWorkspacePermission(
      actor,
      instance.workspaceId,
      [Permission.WORKFLOW_MANAGE],
      {
        type: ShareResourceType.FILE,
        id: instance.fileId,
      },
    );
  }

  private async assertWorkspacePermission(
    actor: Actor,
    workspaceId: string,
    permissions: Permission[],
    target?: { type: ShareResourceType; id: string },
  ): Promise<void> {
    const allowed = await this.workspaceAccessService.hasEffectivePermissions(
      actor.id,
      workspaceId,
      permissions,
      target,
    );
    if (!allowed) {
      throw new ForbiddenException({
        message: 'You do not have permission for this workflow action.',
        errorCode: 'WORKFLOW_PERMISSION_DENIED',
      });
    }
  }

  private async assertWorkspaceUsers(workspaceId: string, userIds: string[]): Promise<void> {
    const uniqueIds = [...new Set(userIds.filter(Boolean))];
    if (uniqueIds.length === 0) return;
    const count = await this.membershipRepository.count({
      where: { workspaceId, userId: In(uniqueIds) },
    });
    if (count !== uniqueIds.length) {
      throw new ForbiddenException({
        message: 'Workflow assignees must belong to the workspace.',
        errorCode: 'WORKFLOW_USER_NOT_IN_WORKSPACE',
      });
    }
  }

  private async recordAction(
    workflowInstanceId: string,
    stepInstanceId: string | null,
    actorId: string,
    action: ApprovalActionType,
    comment: string | null,
    metadata: Record<string, unknown>,
    manager?: EntityManager,
  ): Promise<void> {
    const approvalActionRepository =
      manager?.getRepository(ApprovalActionEntity) ?? this.approvalActionRepository;
    await approvalActionRepository.save(
      approvalActionRepository.create({
        workflowInstanceId,
        stepInstanceId,
        actorId,
        action,
        comment,
        metadata,
      }),
    );
  }

  private async sendWorkflowReminder(
    instance: WorkflowInstanceEntity,
    step: WorkflowStepInstanceEntity,
    actorId: string,
    comment: string | null,
    automated: boolean,
    manager?: EntityManager,
  ): Promise<void> {
    await this.recordAction(
      instance.id,
      step.id,
      actorId,
      ApprovalActionType.REMIND,
      comment,
      {
        automated,
        dueAt: step.dueAt?.toISOString() ?? null,
      },
      manager,
    );
    await this.audit(
      automated ? 'workflow.deadline_reminder' : 'workflow.remind',
      { id: actorId },
      instance.workspaceId,
      'workflow_instance',
      instance.id,
      {
        stepInstanceId: step.id,
        assigneeId: step.assigneeId,
        automated,
      },
      manager,
    );
    await this.notify(
      step.assigneeId,
      'workflow.reminder',
      'Workflow approval reminder',
      step.name,
      instance,
    );
    if (automated) {
      const membershipRepository =
        manager?.getRepository(WorkspaceMemberEntity) ?? this.membershipRepository;
      const managers = await membershipRepository.find({
        where: {
          workspaceId: instance.workspaceId,
          role: In([WorkspaceRole.OWNER, WorkspaceRole.MANAGER, WorkspaceRole.WORKSPACE_ADMIN]),
        },
        take: 20,
      });
      await Promise.all(
        managers
          .filter((member) => member.userId !== step.assigneeId)
          .map((member) =>
            this.notify(
              member.userId,
              'workflow.escalation',
              'Workflow approval overdue',
              step.name,
              instance,
            ),
          ),
      );
      await this.recordAction(
        instance.id,
        step.id,
        actorId,
        ApprovalActionType.ESCALATE,
        'Overdue approval escalated to workspace managers.',
        {
          automated: true,
          dueAt: step.dueAt?.toISOString() ?? null,
        },
        manager,
      );
    }
  }

  private async notify(
    userId: string | null,
    type: string,
    title: string,
    message: string,
    instance: WorkflowInstanceEntity,
  ): Promise<void> {
    if (!userId) return;
    await this.notificationsService
      .create({
        userId,
        type,
        title,
        message,
        data: {
          workflowInstanceId: instance.id,
          workspaceId: instance.workspaceId,
          fileId: instance.fileId,
          fileVersionId: instance.fileVersionId,
        },
      })
      .catch((error: unknown) => {
        this.logger.warn(
          `Failed to create workflow notification ${type} for user ${userId}, workflow ${instance.id}: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      });
  }

  private emitWorkflowEvent(event: string, instance: WorkflowInstanceEntity): void {
    void Promise.resolve(this.eventsGateway.emitToWorkspace(instance.workspaceId, event, {
      workflowInstanceId: instance.id,
      workspaceId: instance.workspaceId,
      status: instance.status,
      fileId: instance.fileId,
      fileVersionId: instance.fileVersionId,
      currentStepOrder: instance.currentStepOrder,
      updatedAt: instance.updatedAt?.toISOString?.() ?? new Date().toISOString(),
    })).catch(() => this.logger.warn('Workflow realtime delivery failed; reload retained workflow state.'));
  }

  private async audit(
    action: string,
    actor: Actor,
    workspaceId: string,
    resourceType: string,
    resourceId: string,
    details: Record<string, unknown>,
    manager?: EntityManager,
  ): Promise<void> {
    await this.auditService.log(
      { workspaceId, userId: actor.id, action, resourceType, resourceId, details },
      manager,
    );
  }

  private async filterVisible(
    actor: Actor,
    instances: WorkflowInstanceEntity[],
  ): Promise<WorkflowInstanceEntity[]> {
    const result = await Promise.all(
      instances.map(async (instance) => {
        try {
          await this.assertInstanceView(actor, instance);
          return instance;
        } catch {
          return null;
        }
      }),
    );
    return result.filter((instance): instance is WorkflowInstanceEntity => Boolean(instance));
  }

  private async filterByAssignee(
    instances: WorkflowInstanceEntity[],
    assigneeId: string,
  ): Promise<WorkflowInstanceEntity[]> {
    if (instances.length === 0) return [];
    const steps = await this.stepInstanceRepository.find({
      where: {
        workflowInstanceId: In(instances.map((instance) => instance.id)),
        assigneeId,
      },
    });
    const ids = new Set(steps.map((step) => step.workflowInstanceId));
    return instances.filter((instance) => ids.has(instance.id));
  }

  private async serializeTemplate(
    template: WorkflowTemplateEntity,
  ): Promise<Record<string, unknown>> {
    const steps = await this.stepRepository.find({
      where: { workflowTemplateId: template.id },
      order: { stepOrder: 'ASC' },
    });
    return {
      id: template.id,
      workspaceId: template.workspaceId,
      name: template.name,
      description: template.description,
      documentType: template.documentType,
      isActive: template.isActive,
      currentVersion: template.currentVersion,
      createdBy: template.createdBy,
      createdAt: template.createdAt.toISOString(),
      updatedAt: template.updatedAt.toISOString(),
      steps,
    };
  }

  private async serializeInstance(
    actor: Actor,
    instance: WorkflowInstanceEntity,
    includeDetails = false,
  ): Promise<Record<string, unknown>> {
    const templateVersionPromise = instance.workflowTemplateVersionId
      ? this.templateVersionRepository.findOne({
          where: { id: instance.workflowTemplateVersionId },
        })
      : this.templateVersionRepository.findOne({
          where: { workflowTemplateId: instance.workflowTemplateId, versionNumber: 1 },
        });
    const [template, templateVersion, file, version, startedByUser, activeStep, documentLinks] =
      await Promise.all([
        this.templateRepository.findOne({ where: { id: instance.workflowTemplateId } }),
        templateVersionPromise,
        this.fileRepository.findOne({ where: { id: instance.fileId } }),
        this.fileVersionRepository.findOne({ where: { id: instance.fileVersionId } }),
        this.userRepository.findOne({ where: { id: instance.startedBy } }),
        this.stepInstanceRepository.findOne({
          where: { workflowInstanceId: instance.id, status: WorkflowStepInstanceStatus.ACTIVE },
          order: { stepOrder: 'ASC' },
        }),
        this.documentLinksService.listForSource(
          actor,
          instance.workspaceId,
          'workflow_instance',
          instance.id,
        ),
      ]);
    const templateSnapshot: WorkflowTemplateVersionSnapshot | null =
      templateVersion?.snapshot ?? null;
    const base = {
      id: instance.id,
      workflowTemplateId: instance.workflowTemplateId,
      workflowTemplateVersionId: instance.workflowTemplateVersionId ?? templateVersion?.id ?? null,
      workflowTemplateVersion: templateVersion?.versionNumber ?? null,
      workflowTemplateName: templateSnapshot?.template.name ?? template?.name ?? null,
      workspaceId: instance.workspaceId,
      fileId: instance.fileId,
      fileName: file?.name ?? null,
      fileVersionId: instance.fileVersionId,
      fileVersionNumber: version?.versionNumber ?? null,
      fileVersionStatus: version?.status ?? null,
      fileMetadataSnapshot: version?.metadataSnapshot ?? {},
      documentLinks,
      status: instance.status,
      currentStepOrder: instance.currentStepOrder,
      currentStepName: activeStep?.name ?? null,
      currentAssigneeId: activeStep?.assigneeId ?? null,
      startedBy: instance.startedBy,
      startedByName: startedByUser?.name ?? null,
      startedAt: instance.startedAt?.toISOString() ?? null,
      completedAt: instance.completedAt?.toISOString() ?? null,
      cancelledAt: instance.cancelledAt?.toISOString() ?? null,
      createdAt: instance.createdAt.toISOString(),
      updatedAt: instance.updatedAt.toISOString(),
    };
    if (!includeDetails) return base;
    const [steps, actions] = await Promise.all([
      this.stepInstanceRepository.find({
        where: { workflowInstanceId: instance.id },
        order: { stepOrder: 'ASC' },
      }),
      this.approvalActionRepository.find({
        where: { workflowInstanceId: instance.id },
        order: { createdAt: 'ASC' },
      }),
    ]);
    return { ...base, steps, actions };
  }
}
