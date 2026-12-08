import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { presetText } from '../src/features/presets/presetLocalization';
import type { PresetDto } from '../src/features/presets/presetTypes';
import type { SupportedLocale } from '../src/lib/i18n';

for (const name of [
  'iso-19650-cde-v2.0.0',
  'vn-construction-cde-v2.0.0',
  'iso-19650-cde-v2.1.0',
  'vn-construction-cde-v2.1.0',
]) {
  test(`${name} displays localized catalog text while retaining customized source`, () => {
    const preset = JSON.parse(readFileSync(`../docs/presets/${name}.json`, 'utf8'))
      .preset as PresetDto;
    for (const locale of ['en', 'vi-VN', 'ru', 'zh-CN'] as SupportedLocale[]) {
      for (const key of ['name', 'description'] as const) {
        const expected = preset.schema.i18n!.entries[key].translations[locale];
        expect(expected.length).toBeGreaterThan(0);
        expect(presetText(locale, preset.schema.i18n, key, preset[key])).toBe(expected);
        expect(presetText(locale, preset.schema.i18n, key, 'Custom text')).toBe('Custom text');
      }
    }
    expect(preset.schema.i18n!.entries.description.translations.en).toContain(
      name.includes('2.1.0')
        ? name.startsWith('iso')
          ? 'ISO 19650-1/-2:2018'
          : 'TCVN 14177-1/-2:2024'
        : name.startsWith('iso')
          ? 'ISO 19650-1:2018'
          : 'TCVN 14177-1:2024',
    );
  });
}
