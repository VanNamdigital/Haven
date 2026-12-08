import type { PresetSchema } from './preset-types';

export const INFORMATION_ROLES = [
  'APPOINTING_PARTY',
  'LEAD_APPOINTED_PARTY',
  'APPOINTED_PARTY',
] as const;
export type InformationRole = (typeof INFORMATION_ROLES)[number];

/** Validate references at authoring/import time, without changing saved project snapshots. */
export function validatePresetContract(schema: PresetSchema): string[] {
  const errors: string[] = [];
  const uniqueKeys = (items: Array<{ key: string }>, path: string) => {
    const keys = new Set<string>();
    for (const item of items) {
      if (typeof item.key !== 'string' || !item.key.trim() || keys.has(item.key))
        errors.push(`${path} keys must be nonempty and unique`);
      keys.add(item.key);
    }
    return keys;
  };
  const states = uniqueKeys(schema.lifecycleStates.states, 'lifecycleStates.states');
  const fields = uniqueKeys(schema.metadataSchema, 'metadataSchema');
  const workflows = uniqueKeys(schema.approvalWorkflows, 'approvalWorkflows');
  uniqueKeys(schema.validationRules, 'validationRules');
  const regex = (value: unknown, path: string) => {
    if (value === undefined) return;
    try {
      if (typeof value !== 'string') throw new Error();
      new RegExp(value);
    } catch {
      errors.push(`${path} must be a valid regular expression`);
    }
  };
  const edges = new Set<string>();
  for (const edge of schema.lifecycleStates.transitions) {
    const path = `lifecycleStates.transitions.${edge.from}->${edge.to}`;
    if (!states.has(edge.from) || !states.has(edge.to) || edge.from === edge.to || edges.has(path))
      errors.push(`${path} must connect distinct existing states once`);
    edges.add(path);
    for (const guard of edge.guards ?? []) {
      const config = guard.config;
      if (!config || typeof config !== 'object' || Array.isArray(config)) {
        errors.push(`${path} guard config must be an object`);
        continue;
      }
      if (
        guard.type === 'metadata_required' &&
        (!Array.isArray(config.keys) ||
          !config.keys.length ||
          config.keys.some((key) => !fields.has(key)))
      )
        errors.push(`${path} required metadata must reference existing fields`);
      if (guard.type === 'metadata_value') {
        if (typeof config.key !== 'string' || !fields.has(config.key))
          errors.push(`${path} metadata value must reference an existing field`);
        if (config.values === undefined && config.pattern === undefined)
          errors.push(`${path} metadata value requires values or a pattern`);
        if (
          config.values !== undefined &&
          (!Array.isArray(config.values) ||
            !config.values.length ||
            config.values.some((value) => typeof value !== 'string'))
        )
          errors.push(`${path} metadata values must be a nonempty string array`);
        regex(config.pattern, `${path}.metadata_value.pattern`);
      }
      if (
        guard.type === 'approval_complete' &&
        !(typeof config.workflowKey === 'string'
          ? workflows.has(config.workflowKey)
          : workflows.size === 1)
      )
        errors.push(`${path} approval must reference an existing workflow`);
      if (
        ![
          'metadata_required',
          'metadata_value',
          'reason_required',
          'approval_complete',
          'role',
          'custom',
        ].includes(guard.type)
      )
        errors.push(`${path} guard type is unsupported`);
    }
  }
  for (const field of schema.metadataSchema) {
    if (
      ![
        'text',
        'number',
        'select',
        'multi_select',
        'date',
        'user',
        'file_ref',
        'checkbox',
      ].includes(field.type) ||
      typeof field.required !== 'boolean' ||
      typeof field.label !== 'string'
    )
      errors.push(`metadataSchema.${field.key} has an invalid field definition`);
    regex(field.config?.pattern, `metadataSchema.${field.key}.pattern`);
  }
  for (const rule of schema.validationRules) {
    regex(rule.pattern, `validationRules.${rule.key}.pattern`);
    regex(rule.config?.metadataPattern, `validationRules.${rule.key}.metadataPattern`);
    if (
      Array.isArray(rule.config?.metadataFields) &&
      rule.config.metadataFields.some((key) => !fields.has(key))
    )
      errors.push(`validationRules.${rule.key} must reference existing metadata fields`);
  }
  for (const workflow of schema.approvalWorkflows) {
    if (!workflow.steps.length)
      errors.push(`approvalWorkflows.${workflow.key} requires at least one step`);
    for (const step of workflow.steps) {
      if (
        step.approverInformationRoles !== undefined &&
        (!Array.isArray(step.approverInformationRoles) ||
          !step.approverInformationRoles.length ||
          step.approverInformationRoles.some((role) => !INFORMATION_ROLES.includes(role)))
      )
        errors.push(`${workflow.key}.${step.key} has invalid information roles`);
      if (step.restrictToTaskTeam !== undefined && typeof step.restrictToTaskTeam !== 'boolean')
        errors.push(`${workflow.key}.${step.key}.restrictToTaskTeam must be boolean`);
    }
  }
  return errors;
}
