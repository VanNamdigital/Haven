import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  FileEntity,
  FileVersionEntity,
  TransmittalEntity,
  TransmittalDocumentEntity,
  TransmittalRecipientEntity,
  TransmittalReviewEntity,
  TransmittalCommentEntity,
  TransmittalAttachmentEntity,
  UserEntity,
  WorkspaceEntity,
} from '@entities/index';
import { AuditModule } from '@modules/audit/audit.module';
import { NotificationsModule } from '@modules/notifications/notifications.module';
import { CapabilitiesModule } from '@modules/capabilities/capabilities.module';
import { PlatformEventsModule } from '@platform/platform-events.module';
import { TransmittalsController } from './transmittals.controller';
import { TransmittalsService } from './transmittals.service';
import { ReviewController } from './review.controller';
import { ReviewService } from './review.service';
import { CommentController } from './comment.controller';
import { CommentService } from './comment.service';
import { TransmittalCapabilityWorkspaceLookup } from './transmittal-capability-workspace.lookup';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      TransmittalEntity,
      TransmittalDocumentEntity,
      TransmittalRecipientEntity,
      TransmittalReviewEntity,
      TransmittalCommentEntity,
      TransmittalAttachmentEntity,
      FileEntity,
      FileVersionEntity,
      UserEntity,
      WorkspaceEntity,
    ]),
    AuditModule,
    NotificationsModule,
    CapabilitiesModule,
    PlatformEventsModule,
  ],
  controllers: [
    TransmittalsController,
    ReviewController,
    CommentController,
  ],
  providers: [
    TransmittalsService,
    ReviewService,
    CommentService,
    TransmittalCapabilityWorkspaceLookup,
  ],
  exports: [
    TransmittalsService,
    ReviewService,
    CommentService,
  ],
})
export class TransmittalsModule {}
