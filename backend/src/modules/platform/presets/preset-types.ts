/**
 * Shared Preset Engine types (Phase 2).
 * Presets are DATA — never code branches. Keys are unbounded strings.
 */

import { findPluginCatalogEntry } from '../../../generated/plugin-catalog.registry';
import { validatePresetContract, type InformationRole } from './preset-contract-validation';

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

export function validatePluginModuleConfig(
  key: string,
  config: unknown,
  schema = findPluginCatalogEntry(key)?.configSchema,
): string[] {
  if (!schema) return config !== undefined && (!config || typeof config !== 'object' || Array.isArray(config)) ? [`uiModules.${key}.config must be an object`] : [];
  if (config !== undefined && (!config || typeof config !== 'object' || Array.isArray(config))) return [`uiModules.${key}.config must be an object`];
  const values = (config ?? {}) as Record<string, unknown>;
  const errors: string[] = [];
  const properties = schema.properties ?? {};
  for (const property of schema.required ?? []) {
    if (!(property in values)) errors.push(`uiModules.${key}.config.${property} is required`);
  }
  if (schema.additionalProperties === false) {
    for (const property of Object.keys(values)) {
      if (!(property in properties)) errors.push(`uiModules.${key}.config.${property} is not supported`);
    }
  }
  for (const [property, value] of Object.entries(values)) {
    const definition = properties[property];
    if (!definition) continue;
    const validType = definition.type === 'integer'
      ? typeof value === 'number' && Number.isInteger(value)
      : typeof value === definition.type;
    if (!validType) errors.push(`uiModules.${key}.config.${property} must be ${definition.type}`);
    if (definition.enum && !definition.enum.some((allowed) => allowed === value)) errors.push(`uiModules.${key}.config.${property} is not an allowed value`);
  }
  return errors;
}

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

export type FieldValidator = {
  type: 'pattern' | 'min' | 'max' | 'options' | 'custom';
  config: Record<string, unknown>;
};

export type MetadataFieldType =
  | 'text'
  | 'number'
  | 'select'
  | 'multi_select'
  | 'date'
  | 'user'
  | 'file_ref'
  | 'checkbox';

export type MetadataFieldDef = {
  key: string;
  label: string;
  type: MetadataFieldType;
  required: boolean;
  validators?: FieldValidator[];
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
  approverInformationRoles?: InformationRole[];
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

export type ESignHookDef = {
  provider: 'docusign' | 'adobe_sign' | 'viettel_ca' | 'mock';
  templateId?: string;
  config?: Record<string, unknown>;
};

export type ApprovalWorkflowDef = {
  key: string;
  name: string;
  steps: ApprovalStepDef[];
  eSignHook?: ESignHookDef;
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
export type PresetBindingSource = 'PROFILE' | 'CUSTOM' | 'IMPORTED' | 'OVERRIDE';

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

export const PRESET_SCHEMA_BLOCKS = [
  'uiModules',
  'lifecycleStates',
  'metadataSchema',
  'validationRules',
  'approvalWorkflows',
] as const;

export function emptyPresetSchema(): PresetSchema {
  return {
    uiModules: [],
    lifecycleStates: { states: [], transitions: [] },
    metadataSchema: [],
    validationRules: [],
    approvalWorkflows: [],
  };
}

export function validatePresetSchema(schema: unknown): { ok: true; schema: PresetSchema } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return { ok: false, errors: ['schema must be an object'] };
  }
  const s = schema as Partial<PresetSchema>;
  // Reject malformed untrusted JSON before inspecting nested properties.
  for (const [path, items] of Object.entries({ uiModules: s.uiModules, metadataSchema: s.metadataSchema, validationRules: s.validationRules, approvalWorkflows: s.approvalWorkflows, states: s.lifecycleStates?.states, transitions: s.lifecycleStates?.transitions })) {
    if (items !== undefined && (!Array.isArray(items) || items.some(item => !item || typeof item !== 'object' || Array.isArray(item)))) errors.push(`${path} must contain objects`);
  }
  if (errors.length) return { ok: false, errors };
  for (const edge of s.lifecycleStates?.transitions ?? []) {
    if (edge.guards !== undefined && (!Array.isArray(edge.guards) || edge.guards.some(guard => !guard || typeof guard !== 'object' || Array.isArray(guard)))) errors.push('Transition guards must contain objects');
  }
  for (const field of s.metadataSchema ?? []) {
    if (field.config !== undefined && (!field.config || typeof field.config !== 'object' || Array.isArray(field.config))) errors.push('Metadata field config must be an object');
  }
  for (const rule of s.validationRules ?? []) {
    if (rule.config !== undefined && (!rule.config || typeof rule.config !== 'object' || Array.isArray(rule.config))) errors.push('Validation rule config must be an object');
  }
  if (errors.length) return { ok: false, errors };
  for (const block of PRESET_SCHEMA_BLOCKS) {
    if (!(block in s)) {
      errors.push(`Missing required block: ${block}`);
    }
  }
  if (s.uiModules !== undefined && !Array.isArray(s.uiModules)) {
    errors.push('uiModules must be an array');
  } else if (Array.isArray(s.uiModules)) {
    const seen = new Set<string>();
    for (const [index, rawModule] of s.uiModules.entries()) {
      if (!rawModule || typeof rawModule !== 'object' || typeof rawModule.key !== 'string' || typeof rawModule.enabled !== 'boolean') {
        errors.push(`uiModules[${index}] must have a string key and boolean enabled flag`);
        continue;
      }
      if (seen.has(rawModule.key)) errors.push(`uiModules contains duplicate key ${rawModule.key}`);
      seen.add(rawModule.key);
      if (rawModule.label !== undefined && typeof rawModule.label !== 'string') errors.push(`uiModules.${rawModule.key}.label must be a string`);
      if (rawModule.config !== undefined && (!rawModule.config || typeof rawModule.config !== 'object' || Array.isArray(rawModule.config))) {
        errors.push(`uiModules.${rawModule.key}.config must be an object`);
      }
      if (findPluginCatalogEntry(rawModule.key)?.configSchema) {
        errors.push(...validatePluginModuleConfig(rawModule.key, rawModule.config ?? {}));
      } else if (rawModule.config !== undefined) {
        errors.push(...validatePluginModuleConfig(rawModule.key, rawModule.config));
      }
    }
  }
  if (s.lifecycleStates !== undefined) {
    if (!s.lifecycleStates || typeof s.lifecycleStates !== 'object') {
      errors.push('lifecycleStates must be an object');
    } else {
      if (!Array.isArray(s.lifecycleStates.states)) errors.push('lifecycleStates.states must be an array');
      if (!Array.isArray(s.lifecycleStates.transitions)) errors.push('lifecycleStates.transitions must be an array');
    }
  }
  if (s.metadataSchema !== undefined && !Array.isArray(s.metadataSchema)) {
    errors.push('metadataSchema must be an array');
  }
  if (s.validationRules !== undefined && !Array.isArray(s.validationRules)) {
    errors.push('validationRules must be an array');
  }
  if (s.approvalWorkflows !== undefined && !Array.isArray(s.approvalWorkflows)) {
    errors.push('approvalWorkflows must be an array');
  } else if (Array.isArray(s.approvalWorkflows)) {
    for (const workflow of s.approvalWorkflows) {
      if (!workflow || !Array.isArray(workflow.steps)) { errors.push('Approval workflow steps must be an array'); continue; }
      for (const flag of ['preventSelfApproval', 'requireResourceSnapshot'] as const) if (workflow[flag] !== undefined && typeof workflow[flag] !== 'boolean') errors.push(`${workflow.key}.${flag} must be boolean`);
      const keys = new Set<string>();
      for (const step of workflow.steps) {
        if (!step || typeof step.key !== 'string' || keys.has(step.key)) { errors.push('Approval step keys must be unique strings'); continue; }
        keys.add(step.key);
        if (!Number.isInteger(step.order) || step.order < 1) errors.push(`${workflow.key}.${step.key}.order must be a positive integer`);
        if (!['SERIAL', 'PARALLEL'].includes(step.mode)) errors.push(`${workflow.key}.${step.key}.mode is invalid`);
        if (step.requiredApprovals !== undefined && (!Number.isInteger(step.requiredApprovals) || step.requiredApprovals < 1)) errors.push(`${workflow.key}.${step.key}.requiredApprovals must be a positive integer`);
        if (step.slaHours !== undefined && (!Number.isFinite(step.slaHours) || step.slaHours <= 0)) errors.push(`${workflow.key}.${step.key}.slaHours must be positive`);
        if (step.allowDelegation !== undefined && typeof step.allowDelegation !== 'boolean') errors.push(`${workflow.key}.${step.key}.allowDelegation must be boolean`);
        if (workflow.steps.filter(other => other?.order === step.order).length > 1 && step.mode !== 'PARALLEL') errors.push('Steps sharing a stage must use PARALLEL mode');
      }
    }
  }
  if (s.i18n !== undefined) {
    const localization = s.i18n;
    const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
    if (!object(localization) || !object(localization.entries) || (localization.defaultLocale !== undefined && typeof localization.defaultLocale !== 'string')) {
      errors.push('i18n must define an entries object and an optional locale string');
    } else {
      for (const [path, entry] of Object.entries(localization.entries)) {
        if (!path || !object(entry) || typeof entry.source !== 'string' || !object(entry.translations) || Object.entries(entry.translations).some(([locale, text]) => !locale || typeof text !== 'string')) {
          errors.push(`i18n.entries.${path} must define source text and string translations`);
        }
      }
    }
  }
  if (s.informationManagement !== undefined) {
    const policy = s.informationManagement;
    const states = Array.isArray(s.lifecycleStates?.states) ? s.lifecycleStates.states.map(state => state.key) : [];
    if (!policy || typeof policy !== 'object' || !Number.isInteger(policy.revision) || policy.revision < 1 || typeof policy.enabled !== 'boolean'
      || (policy.restrictWipToTaskTeam !== undefined && typeof policy.restrictWipToTaskTeam !== 'boolean') || (policy.requireRegisteredTeams !== undefined && typeof policy.requireRegisteredTeams !== 'boolean') || typeof policy.deliveryPlanning !== 'boolean' || typeof policy.handover !== 'boolean' || (policy.enabled && (!states.includes(policy.workingState) || policy.workingState !== states[0]))
      || !Array.isArray(policy.releaseStates) || (policy.enabled && !policy.releaseStates.length) || policy.releaseStates.some(state => !states.includes(state)) || (policy.handover && !policy.deliveryPlanning)) errors.push('informationManagement policy must reference valid lifecycle states and boolean feature flags');
  }
  if (errors.length > 0) return { ok: false, errors };
  errors.push(...validatePresetContract(s as PresetSchema));
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, schema: s as PresetSchema };
}

export function mergePresetSchema(
  base: PresetSchema,
  overrides: Record<string, unknown> | null | undefined,
): PresetSchema {
  if (!overrides || Object.keys(overrides).length === 0) {
    return {
      ...(base.i18n ? { i18n: JSON.parse(JSON.stringify(base.i18n)) } : {}),
      ...(base.informationManagement ? { informationManagement: { ...base.informationManagement, releaseStates: [...base.informationManagement.releaseStates] } } : {}),
      uiModules: [...base.uiModules],
      lifecycleStates: {
        states: [...base.lifecycleStates.states],
        transitions: [...base.lifecycleStates.transitions],
      },
      metadataSchema: [...base.metadataSchema],
      validationRules: [...base.validationRules],
      approvalWorkflows: [...base.approvalWorkflows],
    };
  }
  const merged = emptyPresetSchema();
  const overrideSchema = overrides as Partial<PresetSchema>;
  if (overrideSchema.informationManagement ?? base.informationManagement) {
    merged.informationManagement = JSON.parse(JSON.stringify(overrideSchema.informationManagement ?? base.informationManagement));
  }
  const localization = overrideSchema.i18n ?? base.i18n;
  if (localization) {
    merged.i18n = JSON.parse(JSON.stringify({ ...base.i18n, ...overrideSchema.i18n, entries: { ...(base.i18n?.entries ?? {}), ...(overrideSchema.i18n?.entries ?? {}) } }));
  }
  merged.uiModules = Array.isArray(overrideSchema.uiModules)
    ? [...(overrideSchema.uiModules as UiModuleFlag[])]
    : [...base.uiModules];
  merged.lifecycleStates = overrideSchema.lifecycleStates
    ? {
        states: [...(overrideSchema.lifecycleStates.states ?? [])],
        transitions: [...(overrideSchema.lifecycleStates.transitions ?? [])],
      }
    : {
        states: [...base.lifecycleStates.states],
        transitions: [...base.lifecycleStates.transitions],
      };
  merged.metadataSchema = Array.isArray(overrideSchema.metadataSchema)
    ? [...(overrideSchema.metadataSchema as MetadataFieldDef[])]
    : [...base.metadataSchema];
  merged.validationRules = Array.isArray(overrideSchema.validationRules)
    ? [...(overrideSchema.validationRules as ValidationRuleDef[])]
    : [...base.validationRules];
  merged.approvalWorkflows = Array.isArray(overrideSchema.approvalWorkflows)
    ? [...(overrideSchema.approvalWorkflows as ApprovalWorkflowDef[])]
    : [...base.approvalWorkflows];
  return merged;
}

export function deepCloneSchema(schema: PresetSchema): PresetSchema {
  return JSON.parse(JSON.stringify(schema)) as PresetSchema;
}
