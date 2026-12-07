import type { EventPublisherPort, PlatformEvent } from '@platform/ports';

export type EventPublishFailure = Readonly<{
  event: PlatformEvent;
  error: unknown;
}>;

export type EventPublishFailureSink = (failure: EventPublishFailure) => Promise<void> | void;

/**
 * Transitional failure-isolation wrapper for callers that do not yet have a
 * transaction context. M3 production paths use TransactionalEventPublisher.
 */
export class BestEffortEventPublisher implements EventPublisherPort {
  constructor(
    private readonly delegate: EventPublisherPort,
    private readonly failureSink?: EventPublishFailureSink,
  ) {}

  async publish(event: PlatformEvent): Promise<void> {
    try {
      await this.delegate.publish(event);
    } catch (error: unknown) {
      await this.reportFailure({ event, error });
    }
  }

  private async reportFailure(failure: EventPublishFailure): Promise<void> {
    if (!this.failureSink) return;

    try {
      await this.failureSink(failure);
    } catch {
      // The primary operation must remain isolated even when reporting fails.
    }
  }
}
