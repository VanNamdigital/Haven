import { Injectable } from '@nestjs/common';
import type { EventPublisherPort, PlatformEvent } from '@platform/ports';

export type PlatformEventHandler = (event: PlatformEvent) => Promise<void> | void;

/**
 * Opt-in, in-process implementation for isolated tests and local composition.
 * It is not registered by AppModule or the worker; production uses the M3
 * transactional outbox.
 */
@Injectable()
export class InMemoryEventPublisher implements EventPublisherPort {
  private readonly handlersByKey = new Map<string, Set<PlatformEventHandler>>();

  subscribe(eventKey: string, handler: PlatformEventHandler): () => void {
    const handlers = this.handlersByKey.get(eventKey) ?? new Set<PlatformEventHandler>();
    handlers.add(handler);
    this.handlersByKey.set(eventKey, handlers);

    return () => {
      const registeredHandlers = this.handlersByKey.get(eventKey);
      registeredHandlers?.delete(handler);
      if (registeredHandlers?.size === 0) {
        this.handlersByKey.delete(eventKey);
      }
    };
  }

  async publish(event: PlatformEvent): Promise<void> {
    const handlers = [...(this.handlersByKey.get(event.key) ?? [])];
    await Promise.all(handlers.map((handler) => handler(event)));
  }
}
