import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StoragePoolEntity, StorageReservationEntity, UserEntity, WorkspaceEntity } from '@entities/index';
import { StoragePoolsController } from './storage-pools.controller';
import { StoragePoolsService } from './storage-pools.service';

@Module({
  imports: [TypeOrmModule.forFeature([StoragePoolEntity, StorageReservationEntity, UserEntity, WorkspaceEntity])],
  controllers: [StoragePoolsController],
  providers: [StoragePoolsService],
  exports: [StoragePoolsService],
})
export class StoragePoolsModule {}
