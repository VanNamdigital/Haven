import type { WorkspaceSolutionProfile } from '../../lib/types';
import type { PresetSchema } from './presetTypes';

/** Choose existing capability defaults from features, independently of a preset key. */
export function getPresetSolutionProfile(schema: PresetSchema): WorkspaceSolutionProfile {
  const modules = new Set(
    schema.uiModules.filter((module) => module.enabled).map((module) => module.key),
  );
  if (schema.informationManagement?.enabled || modules.has('transmittals'))
    return 'construction_cde';
  if (modules.has('rfis')) return 'project_management';
  if (schema.approvalWorkflows.length) return 'internal_office';
  return 'simple_drive';
}
