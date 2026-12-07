import { describe, expect, it } from '@jest/globals';
import { PresetEngineResolver } from './preset-engine-resolver.service';
import type { PresetBindingService } from './preset-binding.service';
import type { Repository } from 'typeorm';
import type { FileEntity } from '@entities/file.entity';
import { emptyPresetSchema } from './preset-types';

describe('PresetEngineResolver', () => {
  it('returns DEFAULT_EMPTY when no binding', async () => {
    const bindingService = {
      getActiveBinding: async () => null,
      resolveSchemaSnapshot: () => emptyPresetSchema(),
    } as unknown as PresetBindingService;
    const resolver = new PresetEngineResolver(
      bindingService,
      {} as Repository<FileEntity>,
    );
    const result = await resolver.resolve('ws-1');
    expect(result.source).toBe('DEFAULT_EMPTY');
    expect(result.validationRules).toEqual([]);
  });

  it('resolves a bound preset and caches the result', async () => {
    let calls = 0;
    const schema = {
      ...emptyPresetSchema(),
      uiModules: [
        { key: 'documents', enabled: true },
        { key: 'haven-not-installed', enabled: true },
      ],
      validationRules: [
        {
          key: 'r1',
          label: 'R1',
          kind: 'naming' as const,
          severity: 'BLOCK' as const,
          pattern: '^ok$',
        },
      ],
    };
    const bindingService = {
      getActiveBinding: async () => {
        calls += 1;
        return {
          id: 'bind-1',
          presetId: 'preset-1',
          presetSemver: '1.0.0',
          preset: { key: 'custom' },
          schemaSnapshot: schema,
          overrides: {},
        };
      },
      resolveSchemaSnapshot: () => schema,
    } as unknown as PresetBindingService;
    const resolver = new PresetEngineResolver(
      bindingService,
      {} as Repository<FileEntity>,
    );

    const first = await resolver.resolve('ws-1');
    const second = await resolver.resolve('ws-1');
    expect(first.source).toBe('BOUND');
    expect(first.validationRules).toHaveLength(1);
    expect(first.uiModules).toEqual([{ key: 'documents', enabled: true }]);
    expect(second.bindingId).toBe('bind-1');
    expect(calls).toBe(1);

    resolver.invalidate('ws-1');
    await resolver.resolve('ws-1');
    expect(calls).toBe(2);
  });

  it('resolveForFile uses the file workspace', async () => {
    const bindingService = {
      getActiveBinding: async () => null,
      resolveSchemaSnapshot: () => emptyPresetSchema(),
    } as unknown as PresetBindingService;
    const fileRepo = {
      findOne: async () => ({ id: 'f1', workspaceId: 'ws-9' }),
    } as unknown as Repository<FileEntity>;
    const resolver = new PresetEngineResolver(
      bindingService,
      fileRepo,
    );
    const result = await resolver.resolveForFile('f1');
    expect(result.source).toBe('DEFAULT_EMPTY');
  });
});
