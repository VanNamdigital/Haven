import {
  CAPABILITY_KEYS,
  type CapabilityDefinition,
  type CapabilityKey,
  type CapabilityModeValue,
  type SolutionProfileDefinition,
  type SolutionProfileKey,
} from '@common/contracts/capability';

export const CAPABILITY_CATALOG: readonly CapabilityDefinition[] = [
  {
    key: 'files',
    name: 'Files',
    category: 'drive',
    description: 'Folders, files, versions, preview, download, and lifecycle actions.',
    version: '1',
  },
  {
    key: 'sharing',
    name: 'Sharing',
    category: 'drive',
    description: 'Internal sharing, public links, and access delegation.',
    version: '1',
  },
  {
    key: 'search',
    name: 'Search',
    category: 'platform',
    description: 'Workspace search and indexed discovery.',
    version: '1',
  },
  {
    key: 'metadata',
    name: 'Metadata',
    category: 'business',
    description: 'Structured document metadata and classification workflows.',
    version: '1',
  },
  {
    key: 'workflow',
    name: 'Workflow',
    category: 'business',
    description: 'Version-scoped document workflow templates and instances.',
    version: '1',
  },
  {
    key: 'approval',
    name: 'Approval',
    category: 'business',
    description: 'Approval actions and approval-specific work queues.',
    version: '1',
  },
  {
    key: 'review',
    name: 'Review',
    category: 'business',
    description: 'Formal review assignments, comments, and decisions.',
    version: '1',
  },
  {
    key: 'transmittal',
    name: 'Transmittal',
    category: 'business',
    description: 'Controlled issue and receipt of version-pinned document packages.',
    version: '1',
  },
  {
    key: 'tasks',
    name: 'Tasks',
    category: 'business',
    description: 'Workspace task boards and task lifecycle management.',
    version: '1',
  },
  {
    key: 'issues',
    name: 'Issues',
    category: 'business',
    description: 'Issue registers, file comments, and issue resolution.',
    version: '1',
  },
  {
    key: 'handover',
    name: 'Handover',
    category: 'business',
    description: 'Controlled package handover and acceptance records.',
    version: '1',
  },
];

function modes(overrides: Partial<Record<CapabilityKey, CapabilityModeValue>>): Record<CapabilityKey, CapabilityModeValue> {
  return {
    ...(Object.fromEntries(CAPABILITY_KEYS.map((key) => [key, 'DISABLED'])) as Record<CapabilityKey, CapabilityModeValue>),
    ...overrides,
  };
}

export const SOLUTION_PROFILES: readonly SolutionProfileDefinition[] = [
  {
    key: 'simple_drive',
    name: 'Simple Drive',
    description: 'A complete Drive experience without business-workflow navigation.',
    defaultModes: modes({ files: 'ACTIVE', sharing: 'ACTIVE', search: 'ACTIVE' }),
  },
  {
    key: 'internal_office',
    name: 'Internal Office',
    description: 'Drive with structured metadata and lightweight approvals.',
    defaultModes: modes({
      files: 'ACTIVE',
      sharing: 'ACTIVE',
      search: 'ACTIVE',
      metadata: 'ACTIVE',
      approval: 'ACTIVE',
    }),
  },
  {
    key: 'project_management',
    name: 'Project Management',
    description: 'Drive with workflow, tasks, and issue management.',
    defaultModes: modes({
      files: 'ACTIVE',
      sharing: 'ACTIVE',
      search: 'ACTIVE',
      workflow: 'ACTIVE',
      tasks: 'ACTIVE',
      issues: 'ACTIVE',
    }),
  },
  {
    key: 'construction_cde',
    name: 'Construction / CDE',
    description: 'A controlled document environment with review and transmittal capability.',
    defaultModes: modes({
      files: 'ACTIVE',
      sharing: 'ACTIVE',
      search: 'ACTIVE',
      metadata: 'ACTIVE',
      workflow: 'ACTIVE',
      approval: 'ACTIVE',
      review: 'ACTIVE',
      transmittal: 'ACTIVE',
      tasks: 'ACTIVE',
      issues: 'ACTIVE',
      handover: 'ACTIVE',
    }),
  },
  {
    key: 'custom',
    name: 'Custom Solution',
    description: 'An administrator-selected capability set. Files starts enabled so the workspace remains usable.',
    defaultModes: modes({ files: 'ACTIVE' }),
  },
];

export function getSolutionProfile(key: string | null | undefined): SolutionProfileDefinition {
  return SOLUTION_PROFILES.find((profile) => profile.key === key) ?? SOLUTION_PROFILES[0];
}

export function isRegisteredSolutionProfile(key: string): key is SolutionProfileKey {
  return SOLUTION_PROFILES.some((profile) => profile.key === key);
}
