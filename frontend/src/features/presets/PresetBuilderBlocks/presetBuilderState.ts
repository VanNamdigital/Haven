import type { PresetSchema, UiModuleFlag } from '../presetTypes';

export type PresetBuilderAction =
  | { type: 'SET_META'; name?: string; description?: string; key?: string }
  | { type: 'SET_SCHEMA'; schema: PresetSchema }
  | { type: 'SET_UI_MODULES'; uiModules: UiModuleFlag[] }
  | { type: 'SET_LIFECYCLE'; lifecycleStates: PresetSchema['lifecycleStates'] }
  | { type: 'SET_METADATA_SCHEMA'; metadataSchema: PresetSchema['metadataSchema'] }
  | { type: 'SET_VALIDATION_RULES'; validationRules: PresetSchema['validationRules'] }
  | { type: 'SET_APPROVAL_WORKFLOWS'; approvalWorkflows: PresetSchema['approvalWorkflows'] };

export type PresetBuilderState = {
  key: string;
  name: string;
  description: string;
  semver: string;
  schema: PresetSchema;
};

export function presetBuilderReducer(
  state: PresetBuilderState,
  action: PresetBuilderAction,
): PresetBuilderState {
  switch (action.type) {
    case 'SET_META':
      return {
        ...state,
        key: action.key ?? state.key,
        name: action.name ?? state.name,
        description: action.description ?? state.description,
      };
    case 'SET_SCHEMA':
      return { ...state, schema: action.schema };
    case 'SET_UI_MODULES':
      return { ...state, schema: { ...state.schema, uiModules: action.uiModules } };
    case 'SET_LIFECYCLE':
      return { ...state, schema: { ...state.schema, lifecycleStates: action.lifecycleStates } };
    case 'SET_METADATA_SCHEMA':
      return { ...state, schema: { ...state.schema, metadataSchema: action.metadataSchema } };
    case 'SET_VALIDATION_RULES':
      return { ...state, schema: { ...state.schema, validationRules: action.validationRules } };
    case 'SET_APPROVAL_WORKFLOWS':
      return { ...state, schema: { ...state.schema, approvalWorkflows: action.approvalWorkflows } };
    default:
      return state;
  }
}

export const DEFAULT_BUILDER_STATE: PresetBuilderState = {
  key: 'org_custom_preset',
  name: 'Custom Preset',
  description: '',
  semver: '1.0.0',
  schema: {
    uiModules: [
      { key: 'documents', enabled: true },
      { key: 'drawings', enabled: false },
      { key: 'models', enabled: false },
      { key: 'transmittals', enabled: false },
      { key: 'rfis', enabled: false },
      { key: 'logs', enabled: true },
    ],
    lifecycleStates: {
      states: [{ key: 'draft', name: 'Nháp', color: '#9E9E9E' }],
      transitions: [],
    },
    metadataSchema: [],
    validationRules: [],
    approvalWorkflows: [],
  },
};
