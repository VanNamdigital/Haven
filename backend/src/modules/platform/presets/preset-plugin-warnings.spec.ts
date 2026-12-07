import { describe, expect, it } from '@jest/globals';
import { presetPluginWarnings } from './preset-io.service';
import { emptyPresetSchema } from './preset-types';

describe('portable preset dependencies', () => {
  it('warns about unavailable packages without deleting their configuration', () => {
    const schema = { ...emptyPresetSchema(), uiModules: [
      { key: 'documents', enabled: true },
      { key: 'missing-package-panel', enabled: true, config: { saved: 'value' } },
    ] };
    const warnings = presetPluginWarnings(schema);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('missing-package-panel');
    expect(schema.uiModules[1].config).toEqual({ saved: 'value' });
  });
});
