import { describe, expect, it } from '@jest/globals';
import { renderWatermarkTemplate, validateWatermarkTemplate } from './watermark-template';

describe('watermark identity/time contract', () => {
  const context = { workspace: 'Hồ sơ 中文', recipient: 'Nguyễn Văn An', issuedAt: new Date('2026-10-04T01:02:03.000Z'), identitySource: 'authenticated-user' as const };
  it('renders verified identity and Asia/Saigon issuance, independent of server timezone', () => {
    expect(renderWatermarkTemplate('{workspace} | {recipient} | {issuedAt}', context)).toBe('Hồ sơ 中文 | Nguyễn Văn An | 2026-10-04 08:02:03 +07:00');
    expect(renderWatermarkTemplate('CONFIDENTIAL', context)).toContain('Nguyễn Văn An | 2026-10-04 08:02:03 +07:00');
  });
  it('does not recursively interpolate a recipient-controlled name', () => {
    expect(renderWatermarkTemplate('{recipient}', { ...context, recipient: '{workspace} Русский' })).toBe('{workspace} Русский');
  });
  it('labels public-link identity explicitly and rejects unsupported placeholders/control characters', () => {
    expect(renderWatermarkTemplate('{recipient} | {identitySource}', { ...context, recipient: 'Public link 123', identitySource: 'public-link' })).toBe('Public link 123 | public-link');
    for (const invalid of ['', '{email}', '{recipient', 'a\nb', 'a\u202eb']) expect(validateWatermarkTemplate(invalid)).toBe(false);
    expect(validateWatermarkTemplate('Tiếng Việt 中文 Русский')).toBe(true);
  });
});
