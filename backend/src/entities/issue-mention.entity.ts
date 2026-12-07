import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { UserEntity } from './user.entity';
import { IssueEntity } from './issue.entity';
import { IssueMessageEntity } from './issue-message.entity';

@Entity({ name: 'issue_mentions' })
@Index(['mentionedUserId', 'isRead'])
export class IssueMentionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'issue_id', type: 'uuid' })
  issueId!: string;

  @Column({ name: 'message_id', type: 'uuid', nullable: true })
  messageId!: string | null;

  @Column({ name: 'mentioned_user_id', type: 'uuid' })
  mentionedUserId!: string;

  @Column({ name: 'is_read', type: 'boolean', default: false })
  isRead!: boolean;

  @ManyToOne(() => IssueEntity, (issue) => issue.mentions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'issue_id' })
  issue!: IssueEntity;

  @ManyToOne(() => IssueMessageEntity, (message) => message.mentions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'message_id' })
  message!: IssueMessageEntity | null;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'mentioned_user_id' })
  mentionedUser!: UserEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
