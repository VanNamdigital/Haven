import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserEntity } from '@entities/user.entity';
import { UserSessionEntity } from '@entities/user-session.entity';
import { FolderEntity, WorkspaceEntity, WorkspaceMemberEntity } from '@entities/index';
import { AuditModule } from '@modules/audit/audit.module';
import { StoragePoolsModule } from '@modules/storage-pools/storage-pools.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { SessionsService } from './sessions.service';
import { KeycloakAdminService } from './keycloak-admin.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity, UserSessionEntity, WorkspaceEntity, WorkspaceMemberEntity, FolderEntity]),
    AuditModule,
    StoragePoolsModule,
  ],
  controllers: [UsersController],
  providers: [UsersService, SessionsService, KeycloakAdminService],
  exports: [UsersService, SessionsService, KeycloakAdminService],
})
export class UsersModule {}
