import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { TaskStatus } from './enums';
import { TaskBoardEntity } from './task-board.entity';

@Entity({ name: 'task_columns' })
@Index(['boardId', 'sortOrder'])
export class TaskColumnEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'board_id', type: 'uuid' })
  boardId!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ name: 'order', type: 'int', default: 0 })
  sortOrder!: number;

  @Column({ name: 'mapped_status', type: 'varchar', length: 32 })
  mappedStatus!: TaskStatus;

  @ManyToOne(() => TaskBoardEntity, (board) => board.columns, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'board_id' })
  board!: TaskBoardEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
