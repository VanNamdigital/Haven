import { Global, Module } from '@nestjs/common';
import { AuditModule } from '@modules/audit/audit.module';
import { EmailModule } from '@modules/email/email.module';
import { WsModule } from '@modules/ws/ws.module';
import { OutboxDispatcher } from './events/outbox-dispatcher';
import { PlatformEventSubscribers } from './events/platform-event-subscribers';
import { PlatformOutboxModule } from './platform-outbox.module';

/**
 * Shared durable publisher. Delivery runs after commit and can be resumed by
 * any API replica after restart without replaying successful subscribers.
 */
@Global()
@Module({
  imports: [PlatformOutboxModule, AuditModule, EmailModule, WsModule],
  providers: [
    OutboxDispatcher,
    PlatformEventSubscribers,
  ],
  exports: [PlatformOutboxModule],
})
export class PlatformEventsModule {}
