import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { StoragePoolType } from './enums';
import { UserEntity } from './user.entity';

@Entity({ name: 'storage_pools' })
@Index(['ownerUserId', 'poolType'], { unique: true })
export class StoragePoolEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'owner_user_id', type: 'uuid' })
  ownerUserId!: string;

  @Column({ name: 'pool_type', type: 'varchar', length: 24, default: StoragePoolType.PERSONAL })
  poolType!: StoragePoolType;

  @Column({ name: 'quota_bytes', type: 'bigint', default: '5368709120' })
  quotaBytes!: string;

  @Column({ name: 'used_bytes', type: 'bigint', default: '0' })
  usedBytes!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'owner_user_id' })
  owner!: UserEntity;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
