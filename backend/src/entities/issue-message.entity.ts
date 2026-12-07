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
import { IssueEntity } from './issue.entity';
import { IssueAttachmentEntity } from './issue-attachment.entity';
import { IssueMentionEntity } from './issue-mention.entity';

@Entity({ name: 'issue_messages' })
@Index(['issueId', 'createdAt'])
export class IssueMessageEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'issue_id', type: 'uuid' })
  issueId!: string;

  @Column({ name: 'sender_id', type: 'uuid' })
  senderId!: string;

  @Column({ type: 'text' })
  message!: string;

  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt!: Date | null;

  @ManyToOne(() => IssueEntity, (issue) => issue.messages, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'issue_id' })
  issue!: IssueEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'sender_id' })
  sender!: UserEntity;

  @OneToMany(() => IssueAttachmentEntity, (attachment) => attachment.message)
  attachments!: IssueAttachmentEntity[];

  @OneToMany(() => IssueMentionEntity, (mention) => mention.message)
  mentions!: IssueMentionEntity[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
