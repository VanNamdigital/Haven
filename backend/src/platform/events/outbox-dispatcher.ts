import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import type { PlatformEvent } from '@platform/ports';
import { PlatformEventSubscribers } from './platform-event-subscribers';

export const OUTBOX_MAX_ATTEMPTS = 8;
export const outboxRetryDelayMs = (attempt: number): number =>
  Math.min(300_000, 1000 * 2 ** Math.max(0, attempt - 1));

type PendingDelivery = {
  event_id: string;
  subscriber: string;
  attempts: number;
  envelope: PlatformEvent;
};

@Injectable()
export class OutboxDispatcher {
  private readonly logger = new Logger(OutboxDispatcher.name);
  private running = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly subscribers: PlatformEventSubscribers,
  ) {}

  @Interval(1000)
  async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (let index = 0; index < 50; index++) {
        if (!(await this.dispatchOne())) break;
      }
    } catch (error: unknown) {
      // Never log envelope/payloads or transport credentials.
      this.logger.error(`Outbox polling failed: ${error instanceof Error ? error.name : 'Error'}`);
    } finally {
      this.running = false;
    }
  }

  async dispatchOne(): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const rows: PendingDelivery[] = await manager.query(
        `SELECT d.event_id, d.subscriber, d.attempts, e.envelope
         FROM platform_event_deliveries d
         JOIN platform_outbox_events e ON e.id = d.event_id
         WHERE d.status = 'PENDING' AND d.available_at <= now()
         ORDER BY d.available_at, d.event_id, d.subscriber
         FOR UPDATE OF d SKIP LOCKED LIMIT 1`,
      );
      const delivery = rows[0];
      if (!delivery) return false;
      // Claim row briefly, then run subscriber work outside transaction lock.
      // Savepoint keeps database effects atomic when consumer fails.
      await manager.query('SAVEPOINT outbox_delivery');
      try {
        await this.subscribers.handle(delivery.subscriber, {
          ...delivery.envelope,
          occurredAt: new Date(delivery.envelope.occurredAt),
        }, manager);
        await manager.query(
          `UPDATE platform_event_deliveries SET status = 'DELIVERED', delivered_at = now(),
             attempts = attempts + 1, last_error = NULL WHERE event_id = $1 AND subscriber = $2`,
          [delivery.event_id, delivery.subscriber],
        );
      } catch (error: unknown) {
        await manager.query('ROLLBACK TO SAVEPOINT outbox_delivery');
        const attempt = delivery.attempts + 1;
        const dead = attempt >= OUTBOX_MAX_ATTEMPTS;
        await manager.query(
          `UPDATE platform_event_deliveries SET status = $3, attempts = $4,
             available_at = now() + ($5 * interval '1 millisecond'), last_error = $6
           WHERE event_id = $1 AND subscriber = $2`,
          [delivery.event_id, delivery.subscriber, dead ? 'DEAD_LETTER' : 'PENDING',
            attempt, dead ? 0 : outboxRetryDelayMs(attempt), error instanceof Error ? error.name : 'Error'],
        );
        if (dead) this.logger.error(`Outbox dead letter ${delivery.event_id}/${delivery.subscriber}`);
      }
      return true;
    });
  }

  /** Operator retry preserves every successful subscriber's receipt. */
  async retryDeadLetter(eventId: string, subscriber: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE platform_event_deliveries SET status = 'PENDING', attempts = 0,
         available_at = now(), last_error = NULL
       WHERE event_id = $1 AND subscriber = $2 AND status = 'DEAD_LETTER'`,
      [eventId, subscriber],
    );
  }
}
