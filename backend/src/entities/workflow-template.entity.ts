import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { UserEntity } from './user.entity';
import { WorkflowInstanceEntity } from './workflow-instance.entity';
import { WorkflowStepEntity } from './workflow-step.entity';
import { WorkflowTemplateVersionEntity } from './workflow-template-version.entity';
import { WorkspaceEntity } from './workspace.entity';

@Entity({ name: 'workflow_templates' })
@Index(['workspaceId', 'isActive'])
export class WorkflowTemplateEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'text', default: '' })
  description!: string;

  @Column({ name: 'document_type', type: 'varchar', length: 120, nullable: true })
  documentType!: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  /** Latest immutable definition published for new workflow instances. */
  @Column({ name: 'current_version', type: 'int', default: 1 })
  currentVersion!: number;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @ManyToOne(() => WorkspaceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  createdByUser!: UserEntity;

  @OneToMany(() => WorkflowStepEntity, (step) => step.template)
  steps!: WorkflowStepEntity[];

  @OneToMany(() => WorkflowInstanceEntity, (instance) => instance.template)
  instances!: WorkflowInstanceEntity[];

  @OneToMany(() => WorkflowTemplateVersionEntity, (version) => version.template)
  versions!: WorkflowTemplateVersionEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
