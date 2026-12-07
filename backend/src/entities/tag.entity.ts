import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { WorkspaceEntity } from './workspace.entity';

@Entity({ name: 'tags' })
@Unique('uq_tag_workspace_name', ['workspaceId', 'name'])
export class TagEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspaceId!: string;

  @Column({ type: 'varchar', length: 128 })
  name!: string;

  @Column({ name: 'parent_id', type: 'uuid', nullable: true })
  parentId!: string | null;

  @ManyToOne(() => WorkspaceEntity, (workspace) => workspace.tags, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: WorkspaceEntity;

  @ManyToOne(() => TagEntity, (tag) => tag.children, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'parent_id' })
  parent!: TagEntity | null;

  @OneToMany(() => TagEntity, (tag) => tag.parent)
  children!: TagEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}