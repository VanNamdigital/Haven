/**
 * Source-of-truth for the dependency direction introduced by the six-layer
 * architecture. The static guard uses this registry to block new Core to
 * Business imports while M2 removes the explicitly recorded legacy entity
 * coupling.
 */
export const DRIVE_CORE_MODULES = [
  'workspaces',
  'folders',
  'files',
  'shares',
  'favorites',
  'search',
] as const;

export const BUSINESS_CAPABILITY_MODULES = [
  'workflows',
  'transmittals',
  'tasks',
  'issues',
  'handover',
] as const;

/**
 * Capability Control is below the Business layer. It may depend on Drive
 * Core/Platform contracts, but Business-owned ORM entities and modules must
 * enter through a registered inversion port instead of a direct import.
 */
export const CAPABILITY_CONTROL_MODULES = ['capabilities'] as const;

/**
 * These imports predate the boundary. Keep the exception narrow and remove it
 * as WorkspacesService is split behind its compatibility facade in M2.
 */
export const LEGACY_CORE_BUSINESS_ENTITY_IMPORTS = {} as const;
