import { Module, forwardRef } from '@nestjs/common';
import { AuthModule } from '@modules/auth/auth.module';
import { UsersModule } from '@modules/users/users.module';
import { WorkspacesModule } from '@modules/workspaces/workspaces.module';
import { REALTIME_PUBLISHER_PORT } from '@platform/ports';
import { EventsGateway } from './events.gateway';

@Module({
  imports: [forwardRef(() => AuthModule), forwardRef(() => UsersModule), WorkspacesModule],
  providers: [
    EventsGateway,
    {
      provide: REALTIME_PUBLISHER_PORT,
      useExisting: EventsGateway,
    },
  ],
  exports: [EventsGateway, REALTIME_PUBLISHER_PORT],
})
export class WsModule {}
