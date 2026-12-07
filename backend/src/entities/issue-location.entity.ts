import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { IssueEntity } from './issue.entity';
import { IssueLocationType } from './enums';

@Entity({ name: 'issue_locations' })
@Index(['issueId', 'locationType'])
export class IssueLocationEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'issue_id', type: 'uuid' })
  issueId!: string;

  @Column({ name: 'location_type', type: 'varchar', length: 32 })
  locationType!: IssueLocationType;

  @Column({ name: 'page_number', type: 'integer', nullable: true })
  pageNumber!: number | null;

  @Column({ name: 'object_id', type: 'varchar', length: 255, nullable: true })
  objectId!: string | null;

  @Column({ name: 'position_x', type: 'double precision', nullable: true })
  positionX!: number | null;

  @Column({ name: 'position_y', type: 'double precision', nullable: true })
  positionY!: number | null;

  @Column({ name: 'position_z', type: 'double precision', nullable: true })
  positionZ!: number | null;

  @Column({ name: 'bbox_json', type: 'jsonb', nullable: true })
  bboxJson!: Record<string, unknown> | null;

  @Column({ name: 'camera_state', type: 'jsonb', nullable: true })
  cameraState!: Record<string, unknown> | null;

  @Column({ name: 'metadata_json', type: 'jsonb', nullable: true })
  metadataJson!: Record<string, unknown> | null;

  @ManyToOne(() => IssueEntity, (issue) => issue.locations, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'issue_id' })
  issue!: IssueEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
