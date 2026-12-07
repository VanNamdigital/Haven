import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { WorkspaceCapabilityEntity } from './workspace-capability.entity';

/**
 * Stable catalog entry for a capability that can be assigned to a workspace.
 *
 * The key is intentionally a string rather than a database enum. The registry
 * owns the supported keys, allowing the catalog to evolve without a schema
 * migration for every new capability.
 */
@Entity({ name: 'capabilities' })
@Index('uq_capabilities_key', ['key'], { unique: true })
@Index('idx_capabilities_enabled', ['enabled'])
export class CapabilityEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 64 })
  key!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 64 })
  category!: string;

  @Column({ type: 'text', default: '' })
  description!: string;

  @Column({ type: 'varchar', length: 32, default: '1' })
  version!: string;

  @Column({ type: 'boolean', default: true })
  enabled!: boolean;

  @OneToMany(() => WorkspaceCapabilityEntity, (assignment) => assignment.capability)
  workspaceCapabilities!: WorkspaceCapabilityEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
