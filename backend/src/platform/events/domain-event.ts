import { randomUUID } from 'node:crypto';
import type { ResourceReference } from '@common/contracts/resource-reference';
import type { PlatformEvent, PlatformEventPayload } from '@platform/ports';

/**
 * The small, cross-capability event vocabulary agreed for M3. A business
 * module may add data to the versioned payload, but should not invent a new
 * transport-specific event shape.
 */
export const STANDARD_PLATFORM_EVENT_KEYS = [
  'file.created',
  'file.version.created',
  'workflow.started',
  'approval.overdue',
  'workflow.approved',
  'workflow.rejected',
  'transmittal.issued',
  'transmittal.closed',
  'issue.created',
] as const;

export type StandardPlatformEventKey = (typeof STANDARD_PLATFORM_EVENT_KEYS)[number];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isStandardPlatformEventKey(key: string): key is StandardPlatformEventKey {
  return (STANDARD_PLATFORM_EVENT_KEYS as readonly string[]).includes(key);
}

/** Durable M3 events use UUID keys because PostgreSQL stores their receipts by ID. */
export function isPlatformEventId(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export type DomainEvent<
  TPayload extends PlatformEventPayload = PlatformEventPayload,
  TKey extends StandardPlatformEventKey = StandardPlatformEventKey,
> = Readonly<Omit<PlatformEvent<TPayload>, 'key'>> &
  Readonly<{
    key: TKey;
  }>;

export type CreateDomainEventInput<
  TPayload extends PlatformEventPayload,
  TKey extends StandardPlatformEventKey = StandardPlatformEventKey,
> = Readonly<{
  key: TKey;
  workspaceId: string | null;
  actorId: string | null;
  resource?: ResourceReference | null;
  occurredAt?: Date;
  id?: string;
  payloadVersion?: number;
  payload: TPayload;
}>;

/**
 * Builds one normalized event envelope before it crosses into a platform
 * publisher. The workspace is validated against the canonical resource
 * reference so a caller cannot emit an event into a different workspace.
 */
export function createDomainEvent<
  TPayload extends PlatformEventPayload,
  TKey extends StandardPlatformEventKey,
>(input: CreateDomainEventInput<TPayload, TKey>): DomainEvent<TPayload, TKey> {
  if (!isStandardPlatformEventKey(input.key)) {
    throw new RangeError(`Unsupported standard event key: ${input.key}`);
  }

  const resource = input.resource ?? null;
  if (resource && resource.workspaceId !== input.workspaceId) {
    throw new RangeError('Event resource workspace must match event workspace.');
  }

  const payloadVersion = input.payloadVersion ?? 1;
  if (!Number.isInteger(payloadVersion) || payloadVersion < 1) {
    throw new RangeError('Event payloadVersion must be a positive integer.');
  }

  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();
  if (Number.isNaN(occurredAt.getTime())) {
    throw new RangeError('Event occurredAt must be a valid date.');
  }

  const id = input.id ?? randomUUID();
  if (!isPlatformEventId(id)) {
    throw new RangeError('Event id must be a UUID.');
  }

  return Object.freeze({
    id,
    key: input.key,
    workspaceId: input.workspaceId,
    actorId: input.actorId,
    resource,
    occurredAt,
    payloadVersion,
    payload: input.payload,
  });
}
