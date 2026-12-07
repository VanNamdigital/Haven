import { describe, expect, it } from '@jest/globals';
import { CAPABILITY_KEYS } from '@common/contracts/capability';
import { getSolutionProfile, SOLUTION_PROFILES } from './solution-profile.registry';

describe('solution profile registry', () => {
  it('defines every capability mode for every supported profile', () => {
    expect(SOLUTION_PROFILES).toHaveLength(5);
    for (const profile of SOLUTION_PROFILES) {
      expect(Object.keys(profile.defaultModes).sort()).toEqual([...CAPABILITY_KEYS].sort());
    }
  });

  it('keeps Simple Drive focused on Drive capabilities', () => {
    const profile = getSolutionProfile('simple_drive');
    expect(profile.defaultModes.files).toBe('ACTIVE');
    expect(profile.defaultModes.sharing).toBe('ACTIVE');
    expect(profile.defaultModes.search).toBe('ACTIVE');
    expect(profile.defaultModes.workflow).toBe('DISABLED');
    expect(profile.defaultModes.transmittal).toBe('DISABLED');
  });

  it.each([
    ['internal_office', ['files', 'sharing', 'search', 'metadata', 'approval']],
    ['project_management', ['files', 'sharing', 'search', 'workflow', 'tasks', 'issues']],
    [
      'construction_cde',
      [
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
      ],
    ],
    ['custom', ['files']],
  ])('%s exposes only its planned active capabilities', (key, expectedActive) => {
    const profile = getSolutionProfile(key);
    const active = CAPABILITY_KEYS.filter((capability) => profile.defaultModes[capability] === 'ACTIVE');

    expect(active).toEqual(expectedActive);
  });

  it('falls back safely to Simple Drive for an unknown legacy profile', () => {
    expect(getSolutionProfile('unknown-legacy-profile').key).toBe('simple_drive');
  });
});
