import type { PresetSchema } from '../preset-types';

export const SIMPLE_DRIVE_PRESET_SCHEMA: PresetSchema = {
  uiModules: [
    { key: 'documents', enabled: true },
    { key: 'drawings', enabled: false },
    { key: 'models', enabled: false },
    { key: 'transmittals', enabled: false },
    { key: 'rfis', enabled: false },
    { key: 'logs', enabled: true },
  ],
  lifecycleStates: {
    states: [{ key: 'active', name: 'Active', color: '#0f6cbd' }],
    transitions: [],
  },
  metadataSchema: [],
  // ZERO naming blocks — accounting users never see ISO errors
  validationRules: [],
  approvalWorkflows: [],
};

export const SIMPLE_DRIVE_PRESET = {
  key: 'simple_drive',
  name: 'Simple Drive',
  description: 'General-purpose drive with no industry naming rules.',
  semver: '1.0.0',
  isSystem: true,
  schema: SIMPLE_DRIVE_PRESET_SCHEMA,
} as const;
