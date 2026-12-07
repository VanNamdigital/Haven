import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { isPlatformEventId } from './domain-event';
import type { EventPublisherPort, EventTransactionContext, PlatformEvent } from '@platform/ports';

/** Only persistence happens on the request path; transport runs after commit. */
@Injectable()
export class TransactionalEventPublisher implements EventPublisherPort {
  constructor(private readonly dataSource: DataSource) {}

  async publish(event: PlatformEvent, transaction?: EventTransactionContext): Promise<void> {
    if (!isPlatformEventId(event.id)) {
      throw new RangeError('Event id must be a UUID.');
    }
    if (!transaction) {
      await this.dataSource.transaction((manager) => this.publish(event, manager));
      return;
    }
    // A repeated event id cannot replace an already accepted event or reset receipts.
    await transaction.query(
      `INSERT INTO platform_outbox_events (id, event_key, envelope)
       VALUES ($1, $2, $3::jsonb) ON CONFLICT (id) DO NOTHING`,
      [event.id, event.key, JSON.stringify(event)],
    );
    await transaction.query(
      `INSERT INTO platform_event_deliveries (event_id, subscriber)
       SELECT $1, subscriber FROM unnest($2::text[]) AS subscriber
       ON CONFLICT (event_id, subscriber) DO NOTHING`,
      [event.id, ['audit', 'notification', 'realtime']],
    );
  }
}
