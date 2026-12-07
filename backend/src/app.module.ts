import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import appConfig from '@config/app.config';
import { envValidationSchema } from '@config/env.validation';
import { DatabaseModule } from '@modules/database/database.module';
import { AuthModule } from '@modules/auth/auth.module';
import { UsersModule } from '@modules/users/users.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { FoldersModule } from '@modules/folders/folders.module';
import { FilesModule } from '@modules/files/files.module';
import { StorageModule } from '@modules/storage/storage.module';
import { StoragePoolsModule } from '@modules/storage-pools/storage-pools.module';
import { AuditModule } from '@modules/audit/audit.module';
import { SearchModule } from '@modules/search/search.module';
import { SharesModule } from '@modules/shares/shares.module';
import { JobsModule } from '@modules/jobs/jobs.module';
import { NotificationsModule } from '@modules/notifications/notifications.module';
import { IssuesModule } from '@modules/issues/issues.module';
import { TasksModule } from '@modules/tasks/tasks.module';
import { WorkflowsModule } from '@modules/workflows/workflows.module';
import { ModelProgressModule } from '@modules/model-progress/model-progress.module';
import { ReportsModule } from '@modules/reports/reports.module';
import { HealthModule } from '@modules/health/health.module';
import { WsModule } from '@modules/ws/ws.module';
import { TagsModule } from '@modules/tags/tags.module';
import { FavoritesModule } from '@modules/favorites/favorites.module';
import { AdminModule } from '@modules/admin/admin.module';
import { TransmittalsModule } from '@modules/transmittals/transmittals.module';
import { CapabilitiesModule } from '@modules/capabilities/capabilities.module';
import { PlatformModule } from '@modules/platform/platform.module';
import { ESignModule } from '@modules/esign/esign.module';
import { PreviewModule } from '@platform/preview/preview.module';
import { PlatformEventsModule } from '@platform/platform-events.module';
import { JwtAuthGuard } from '@common/guards/jwt-auth.guard';
import { CapabilityGuard } from '@common/guards/capability.guard';
import { PermissionsGuard } from '@common/guards/permissions.guard';
import { RateLimitAuditGuard } from '@common/guards/rate-limit-audit.guard';
import { RequestMetricsInterceptor } from '@common/interceptors/request-metrics.interceptor';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig],
      validationSchema: envValidationSchema,
      validationOptions: {
        abortEarly: false,
      },
    }),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => [
        {
          ttl: configService.getOrThrow<number>('app.rateLimitTtlMs'),
          limit: configService.getOrThrow<number>('app.rateLimitMaxRequests'),
        },
      ],
    }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    AuthModule,
    UsersModule,
    WorkspacesModule,
    FoldersModule,
    FilesModule,
    PreviewModule,
    PlatformEventsModule,
    StorageModule,
    StoragePoolsModule,
    AuditModule,
    SearchModule,
    SharesModule,
    JobsModule,
    NotificationsModule,
    IssuesModule,
    TasksModule,
    WorkflowsModule,
    ModelProgressModule,
    ReportsModule,
    HealthModule,
    WsModule,
    TagsModule,
    FavoritesModule,
    AdminModule,
    TransmittalsModule,
    CapabilitiesModule,
    PlatformModule,
    ESignModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: RateLimitAuditGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
    {
      provide: APP_GUARD,
      useClass: CapabilityGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: RequestMetricsInterceptor,
    },
  ],
})
export class AppModule {}
