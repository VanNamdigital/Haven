import { Global, Module } from '@nestjs/common';
import { EVENT_PUBLISHER_PORT } from '@platform/ports';
import { TransactionalEventPublisher } from './events/transactional-event-publisher';

/** Persistence-only outbox module. Safe for API and worker processes. */
@Global()
@Module({
  providers: [
    TransactionalEventPublisher,
    {
      provide: EVENT_PUBLISHER_PORT,
      useExisting: TransactionalEventPublisher,
    },
  ],
  exports: [EVENT_PUBLISHER_PORT],
})
export class PlatformOutboxModule {}
