import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from '@jest/globals';
import { resolveEnabledPluginConfig } from './plugin-module-access.service';

describe('PluginModuleAccessService', () => {
  it('returns preset config for an installed and enabled module', async () => {
    const config = resolveEnabledPluginConfig(
      [{ key: 'watermark', enabled: true, config: { text: 'Internal' } }],
      'watermark',
      () => true,
    );
    expect(config).toEqual({ text: 'Internal' });
  });

  it('rejects disabled modules and plugins absent from the installed catalog', () => {
    expect(() => resolveEnabledPluginConfig(
      [{ key: 'watermark', enabled: false, config: { text: 'Internal' } }],
      'watermark',
      () => true,
    )).toThrow(ForbiddenException);
    expect(() => resolveEnabledPluginConfig(
      [{ key: 'unavailable-plugin', enabled: true }],
      'unavailable-plugin',
      () => false,
    )).toThrow(ForbiddenException);
  });
});
