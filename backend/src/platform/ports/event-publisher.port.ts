import type { ResourceReference } from '@common/contracts/resource-reference';

/**
 * Injection token for publishing domain events. M3 persists the envelope and
 * subscriber receipts in its caller's transaction before asynchronous delivery.
 */
export const EVENT_PUBLISHER_PORT = Symbol('platform.event-publisher-port');

export type PlatformEventPayload = Record<string, unknown>;

export type PlatformEvent<TPayload extends PlatformEventPayload = PlatformEventPayload> = Readonly<{
  id: string;
  key: string;
  workspaceId: string | null;
  actorId: string | null;
  resource: ResourceReference | null;
  occurredAt: Date;
  payloadVersion: number;
  payload: TPayload;
}>;

/** The caller supplies its active database unit of work for atomic enqueue. */
export interface EventTransactionContext {
  query(statement: string, parameters?: unknown[]): Promise<unknown>;
}

export interface EventPublisherPort {
  publish(event: PlatformEvent, transaction?: EventTransactionContext): Promise<void>;
}
