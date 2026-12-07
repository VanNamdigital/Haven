import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { DataSource, IsNull, LessThanOrEqual } from 'typeorm';
import {
  ApprovalStepInstanceEntity,
  ApprovalWorkflowInstanceEntity,
} from '@entities/approval-workflow-instance.entity';
import {
  EVENT_PUBLISHER_PORT,
  type EventPublisherPort,
  type NotificationDelivery,
} from '@platform/ports';
import { createDomainEvent } from '@platform/events/domain-event';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { Permission } from '@common/decorators/permissions.decorator';

@Injectable()
export class ApprovalDeadlinesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly access: WorkspaceAccessService,
    @Inject(EVENT_PUBLISHER_PORT) private readonly events: EventPublisherPort,
  ) {}
  @Interval(60_000)
  async poll() {
    if (this.config.get<boolean>('app.jobWorkerEnabled')) await this.processOverdue();
  }
  async processOverdue(now = new Date()) {
    const due = await this.dataSource
      .getRepository(ApprovalStepInstanceEntity)
      .find({
        where: { status: 'IN_PROGRESS', escalatedAt: IsNull(), dueAt: LessThanOrEqual(now) },
        order: { dueAt: 'ASC' },
        take: 100,
      });
    let count = 0;
    for (const candidate of due) {
      const queued = await this.dataSource.transaction(async (manager) => {
        const instances = manager.getRepository(ApprovalWorkflowInstanceEntity);
        const steps = manager.getRepository(ApprovalStepInstanceEntity);
        const instance = await instances.findOne({
          where: { id: candidate.workflowInstanceId },
          lock: { mode: 'pessimistic_write' },
        });
        const step = await steps.findOne({
          where: { id: candidate.id },
          lock: { mode: 'pessimistic_write' },
        });
        if (
          !instance ||
          instance.status !== 'IN_PROGRESS' ||
          !step ||
          step.status !== 'IN_PROGRESS' ||
          step.escalatedAt ||
          !step.dueAt ||
          step.dueAt > now
        )
          return false;
        const notifications: NotificationDelivery[] = [];
        for (const userId of [
          ...new Set(
            [step.approverUserId, instance.startedBy].filter((id): id is string => Boolean(id)),
          ),
        ]) {
          if (
            !(await this.access.hasEffectivePermissions(userId, instance.workspaceId, [
              Permission.VIEW,
            ]))
          )
            continue;
          notifications.push({
            userId,
            type: 'approval.overdue',
            title: 'Hồ sơ duyệt quá hạn',
            message: `${instance.workflowKey} · ${step.stepKey} đã quá hạn duyệt.`,
            data: {
              workspaceId: instance.workspaceId,
              workflowInstanceId: instance.id,
              stepId: step.id,
              dueAt: step.dueAt.toISOString(),
            },
          });
        }
        await this.events.publish(
          createDomainEvent({
            key: 'approval.overdue',
            workspaceId: instance.workspaceId,
            actorId: null,
            payload: {
              resourceId: instance.id,
              stepId: step.id,
              dueAt: step.dueAt.toISOString(),
              notifications,
            },
          }),
          manager,
        );
        step.escalatedAt = now;
        await steps.save(step);
        return true;
      });
      if (queued) count++;
    }
    return count;
  }
}
