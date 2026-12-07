import { api } from '../lib/api';
import type { WorkspaceSolutionProfile } from '../lib/types';

export type SolutionProfile = { key: WorkspaceSolutionProfile; name: string; description?: string };

/** Known presets also keep workspace creation usable during a staged API rollout. */
export const SOLUTION_PROFILES: readonly SolutionProfile[] = [
  { key: 'simple_drive', name: 'Simple Drive' },
  { key: 'internal_office', name: 'Internal Office' },
  { key: 'project_management', name: 'Project Management' },
  { key: 'construction_cde', name: 'Construction / CDE' },
  { key: 'custom', name: 'Custom Solution' },
];

export async function fetchSolutionProfiles(): Promise<SolutionProfile[]> {
  const response = await api.get('/solution-profiles');
  const payload: unknown = response.data?.data ?? response.data;
  if (!Array.isArray(payload)) throw new Error('Solution profiles could not be loaded.');
  return payload.filter((entry): entry is SolutionProfile =>
    typeof entry === 'object' && entry !== null &&
    SOLUTION_PROFILES.some((profile) => profile.key === entry.key) && typeof entry.name === 'string',
  );
}
