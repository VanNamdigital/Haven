import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'plugin_releases' })
export class PluginReleaseEntity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'plugin_id', type: 'varchar', length: 128 }) pluginId!: string;
  @Column({ type: 'varchar', length: 64 }) version!: string;
  @Index({ unique: true }) @Column({ type: 'varchar', length: 64 }) sha256!: string;
  @Column({ type: 'varchar', length: 32 }) status!: 'VALIDATED' | 'APPROVED' | 'REJECTED';
  @Column({ name: 'storage_key', type: 'varchar', length: 512 }) storageKey!: string;
  @Column({ name: 'uploaded_by', type: 'uuid' }) uploadedBy!: string;
  @Column({ name: 'reviewed_by', type: 'uuid', nullable: true }) reviewedBy!: string | null;
  @Column({ type: 'jsonb' }) manifest!: Record<string, unknown>;
  @Column({ name: 'validation', type: 'jsonb' }) validation!: Record<string, unknown>;
  @Column({ type: 'text', nullable: true }) review!: string | null;
  @CreateDateColumn({ name: 'created_at' }) createdAt!: Date;
}
