import type { CapabilityAccessIntent, CapabilityKey } from '../contracts/capability';

export const CAPABILITY_ACCESS_PORT = Symbol('CAPABILITY_ACCESS_PORT');

/** Token-authenticated entry points enforce capability after validating their grant. */
export interface CapabilityAccessPort {
  assertAllowed(workspaceId: string, key: CapabilityKey, intent: CapabilityAccessIntent): Promise<void>;
}
