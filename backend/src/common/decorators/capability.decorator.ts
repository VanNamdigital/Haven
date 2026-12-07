import { SetMetadata } from '@nestjs/common';
import type { CapabilityKey } from '@common/contracts/capability';

export const REQUIRED_CAPABILITIES_KEY = 'requiredCapabilities';

/**
 * Declares an AND requirement. Permission checks remain independent and are
 * evaluated by PermissionsGuard before CapabilityGuard.
 */
export const RequireCapability = (...capabilities: CapabilityKey[]) =>
  SetMetadata(REQUIRED_CAPABILITIES_KEY, capabilities);
