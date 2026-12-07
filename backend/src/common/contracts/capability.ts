/**
 * Stable capability vocabulary shared by the API, resolver, and UI. A
 * capability describes product availability; it never grants a permission.
 */
export const CAPABILITY_KEYS = [
  'files',
  'sharing',
  'search',
  'metadata',
  'workflow',
  'approval',
  'review',
  'transmittal',
  'tasks',
  'issues',
  'handover',
] as const;

export type CapabilityKey = (typeof CAPABILITY_KEYS)[number];

export const CAPABILITY_MODES = ['ACTIVE', 'READ_ONLY', 'DISABLED'] as const;
export type CapabilityModeValue = (typeof CAPABILITY_MODES)[number];

export const SOLUTION_PROFILE_KEYS = [
  'simple_drive',
  'internal_office',
  'project_management',
  'construction_cde',
  'custom',
] as const;

export type SolutionProfileKey = (typeof SOLUTION_PROFILE_KEYS)[number];

export type CapabilityAccessIntent = 'READ' | 'WRITE';

export type CapabilityDefinition = {
  key: CapabilityKey;
  name: string;
  category: 'drive' | 'platform' | 'business';
  description: string;
  version: string;
};

export type SolutionProfileDefinition = {
  key: SolutionProfileKey;
  name: string;
  description: string;
  defaultModes: Record<CapabilityKey, CapabilityModeValue>;
};

export function isCapabilityKey(value: string): value is CapabilityKey {
  return (CAPABILITY_KEYS as readonly string[]).includes(value);
}

export function isSolutionProfileKey(value: string): value is SolutionProfileKey {
  return (SOLUTION_PROFILE_KEYS as readonly string[]).includes(value);
}
