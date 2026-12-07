import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { WorkflowTemplateVersionSnapshot } from '@common/contracts/workflow-template-version';
import { UserEntity } from './user.entity';
import { WorkflowInstanceEntity } from './workflow-instance.entity';
import { WorkflowTemplateEntity } from './workflow-template.entity';

/**
 * Append-only published workflow definition. Updating a template creates a
 * new row; workflow instances retain this row as their execution contract.
 */
@Entity({ name: 'workflow_template_versions' })
@Index('uq_workflow_template_versions_template_number', ['workflowTemplateId', 'versionNumber'], {
  unique: true,
})
@Index('idx_workflow_template_versions_template_created', ['workflowTemplateId', 'createdAt'])
export class WorkflowTemplateVersionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workflow_template_id', type: 'uuid' })
  workflowTemplateId!: string;

  @Column({ name: 'version_number', type: 'int' })
  versionNumber!: number;

  @Column({ type: 'jsonb' })
  snapshot!: WorkflowTemplateVersionSnapshot;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @ManyToOne(() => WorkflowTemplateEntity, (template) => template.versions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workflow_template_id' })
  template!: WorkflowTemplateEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @OneToMany(() => WorkflowInstanceEntity, (instance) => instance.templateVersion)
  instances!: WorkflowInstanceEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
