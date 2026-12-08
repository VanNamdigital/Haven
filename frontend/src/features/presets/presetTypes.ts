export type PresetLocalization = {
  defaultLocale?: string;
  entries: Record<string, { source: string; translations: Record<string, string> }>;
};

export type UiModuleFlag = {
  key: string;
  enabled: boolean;
  label?: string;
  config?: Record<string, unknown>;
};

export type PluginConfigSchema = {
  type: 'object';
  properties?: Record<string, {
    type: 'string' | 'number' | 'integer' | 'boolean';
    title?: string;
    enum?: Array<string | number | boolean>;
  }>;
  required?: string[];
  additionalProperties?: false;
};

export type PluginCatalogEntry = {
  id: string;
  name: string;
  pluginId: string;
  pluginName: string;
  version: string;
  slot?: string;
  configSchema?: PluginConfigSchema;
};

export type LifecycleState = {
  key: string;
  name: string;
  color: string;
  allowedRoles?: string[];
  readOnly?: boolean;
};

export type TransitionGuard = {
  type: 'metadata_required' | 'metadata_value' | 'reason_required' | 'approval_complete' | 'role' | 'custom';
  config: Record<string, unknown>;
};

export type LifecycleTransition = {
  from: string;
  to: string;
  guards?: TransitionGuard[];
  actions?: string[];
  slaHours?: number;
};

export type MetadataFieldDef = {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'multi_select' | 'date' | 'user' | 'file_ref' | 'checkbox';
  required: boolean;
  validators?: Array<{ type: string; config: Record<string, unknown> }>;
  aiHint?: string;
  config?: Record<string, unknown>;
  displayOrder?: number;
};

export type ValidationRuleDef = {
  key: string;
  label: string;
  kind: 'naming' | 'extension' | 'mime' | 'metadata' | 'size' | 'custom';
  severity: 'WARNING' | 'BLOCK';
  pattern?: string;
  extensions?: string[];
  mimes?: string[];
  metadataKey?: string;
  config?: Record<string, unknown>;
  message?: string;
};

export type ApprovalStepDef = {
  approverInformationRoles?: Array<'APPOINTING_PARTY' | 'LEAD_APPOINTED_PARTY' | 'APPOINTED_PARTY'>;
  restrictToTaskTeam?: boolean;
  key: string;
  name: string;
  order: number;
  mode: 'SERIAL' | 'PARALLEL';
  approverRoles?: string[];
  approverUserIds?: string[];
  requiredApprovals?: number;
  eSignRequired?: boolean;
  slaHours?: number;
  allowDelegation?: boolean;
};

export type ApprovalWorkflowDef = {
  key: string;
  name: string;
  steps: ApprovalStepDef[];
  eSignHook?: { provider: string; templateId?: string; config?: Record<string, unknown> };
  slaHours?: number;
  notificationTemplate?: string;
  preventSelfApproval?: boolean;
  requireResourceSnapshot?: boolean;
};

export type InformationManagementPolicy = {
  restrictWipToTaskTeam?: boolean;
  requireRegisteredTeams?: boolean;
  revision: number;
  enabled: boolean;
  workingState: string;
  releaseStates: string[];
  deliveryPlanning: boolean;
  handover: boolean;
};

export type PresetSchema = {
  i18n?: PresetLocalization;
  informationManagement?: InformationManagementPolicy;
  uiModules: UiModuleFlag[];
  lifecycleStates: {
    states: LifecycleState[];
    transitions: LifecycleTransition[];
  };
  metadataSchema: MetadataFieldDef[];
  validationRules: ValidationRuleDef[];
  approvalWorkflows: ApprovalWorkflowDef[];
};

export type PresetStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export type PresetDto = {
  id: string;
  key: string;
  name: string;
  description: string;
  semver: string;
  status: PresetStatus;
  isSystem: boolean;
  clonedFromId: string | null;
  schema: PresetSchema;
  createdAt: string;
  updatedAt: string;
};

export type ResolvedPreset = {
  i18n?: PresetLocalization;
  informationManagement?: InformationManagementPolicy;
  bindingId: string | null;
  presetId: string | null;
  presetKey: string | null;
  presetSemver: string | null;
  uiModules: UiModuleFlag[];
  lifecycleStates: LifecycleState[];
  lifecycleTransitions: LifecycleTransition[];
  metadataSchema: MetadataFieldDef[];
  validationRules: ValidationRuleDef[];
  approvalWorkflows: ApprovalWorkflowDef[];
  source: 'BOUND' | 'DEFAULT_EMPTY';
};

export function emptyPresetSchema(): PresetSchema {
  return {
    uiModules: [],
    lifecycleStates: { states: [], transitions: [] },
    metadataSchema: [],
    validationRules: [],
    approvalWorkflows: [],
  };
}
