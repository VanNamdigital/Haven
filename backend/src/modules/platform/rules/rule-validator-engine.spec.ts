import { describe, expect, it } from '@jest/globals';
import { RuleValidatorEngine } from './rule-validator-engine';
import type { RuleContext, ValidationRuleDefLike } from './rule-types';

const engine = new RuleValidatorEngine();

const baseCtx = (overrides: Partial<RuleContext> = {}): RuleContext => ({
  resourceType: 'FILE',
  action: 'create',
  fileName: 'ok.pdf',
  extension: 'pdf',
  mimeType: 'application/pdf',
  sizeBytes: 100,
  metadata: {},
  actorId: 'u1',
  workspaceId: 'ws1',
  ...overrides,
});

describe('RuleValidatorEngine', () => {
  it('passes when naming rule matches', async () => {
    const rules: ValidationRuleDefLike[] = [
      {
        key: 'naming',
        kind: 'naming',
        severity: 'BLOCK',
        pattern: '^[A-Z]{2}-\\d{2}\\.pdf$',
      },
    ];
    const result = await engine.validate(baseCtx({ fileName: 'AB-01.pdf' }), rules);
    expect(result.ok).toBe(true);
    expect(result.violations).toHaveLength(0);
  });

  it('blocks when naming rule fails', async () => {
    const rules: ValidationRuleDefLike[] = [
      {
        key: 'naming',
        kind: 'naming',
        severity: 'BLOCK',
        pattern: '^[A-Z]{2}-\\d{2}\\.pdf$',
        message: 'bad name',
      },
    ];
    const result = await engine.validate(baseCtx({ fileName: 'bad_name.pdf' }), rules);
    expect(result.ok).toBe(false);
    expect(result.violations[0].code).toBe('NAMING_VIOLATION');
    expect(result.violations[0].message).toBe('bad name');
  });

  it('warns on extension without blocking', async () => {
    const rules: ValidationRuleDefLike[] = [
      {
        key: 'ext',
        kind: 'extension',
        severity: 'WARNING',
        extensions: ['pdf', 'dwg'],
      },
    ];
    const result = await engine.validate(baseCtx({ extension: 'exe', fileName: 'x.exe' }), rules);
    expect(result.ok).toBe(true);
    expect(result.violations[0].severity).toBe('WARNING');
  });

  it('blocks on missing required metadata', async () => {
    const rules: ValidationRuleDefLike[] = [
      {
        key: 'meta',
        kind: 'metadata',
        severity: 'BLOCK',
        metadataKey: 'discipline',
      },
    ];
    const result = await engine.validate(baseCtx({ metadata: {} }), rules);
    expect(result.ok).toBe(false);
    expect(result.violations[0].code).toBe('METADATA_REQUIRED');
  });

  it('enforces size bounds', async () => {
    const rules: ValidationRuleDefLike[] = [
      {
        key: 'size',
        kind: 'size',
        severity: 'BLOCK',
        config: { max: 10 },
      },
    ];
    const result = await engine.validate(baseCtx({ sizeBytes: 99 }), rules);
    expect(result.ok).toBe(false);
    expect(result.violations[0].code).toBe('SIZE_TOO_LARGE');
  });

  it('is deterministic for the same input', async () => {
    const rules: ValidationRuleDefLike[] = [
      { key: 'n', kind: 'naming', severity: 'BLOCK', pattern: '^a$' },
    ];
    const a = await engine.validate(baseCtx({ fileName: 'b' }), rules);
    const b = await engine.validate(baseCtx({ fileName: 'b' }), rules);
    expect(a).toEqual(b);
  });
});
