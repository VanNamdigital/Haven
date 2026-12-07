import { describe, expect, it } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import type { Repository } from 'typeorm';
import { FileEntity, FileVersionEntity, AntivirusScanStatus } from '@entities/index';
import type { FileDerivativeEntity } from '@entities/file-derivative.entity';
import type { PresetBindingService } from '@modules/platform/presets/preset-binding.service';
import type { ObjectStoragePort } from '@platform/ports';
import { PdfDeliveryService, derivativeId } from './pdf-delivery.service';

const file = { id: 'file', workspaceId: 'workspace', name: 'drawing.pdf', extension: 'pdf', antivirusScanStatus: AntivirusScanStatus.CLEAN, isDeleted: false } as FileEntity;
const version = { id: 'version', storageKey: 'original.pdf', sizeBytes: '100', mimeType: 'application/pdf' } as FileVersionEntity;

function service(options: { installed?: boolean; enabled?: boolean; config?: Record<string, unknown>; cached?: boolean; missing?: boolean } = {}) {
  let originalReads = 0;
  const bindings = {
    getActiveBinding: async () => ({}),
    resolveSchemaSnapshot: () => ({ uiModules: [{ key: 'watermark', enabled: options.enabled ?? true, config: options.config ?? { watermarkText: 'CONFIDENTIAL', opacity: 30 } }] }),
  } as unknown as PresetBindingService;
  const storage = {
    headProcessedObject: async () => {
      if (options.missing) throw new Error('Storage unavailable');
      return { size: 150 };
    },
    getObjectStream: async () => { originalReads += 1; },
  } as unknown as ObjectStoragePort;
  const repo = {
    findOneBy: async () => options.cached ? { storageKey: 'watermarked.pdf', sizeBytes: '150', expiresAt: new Date(Date.now() + 60_000) } : null,
  } as unknown as Repository<FileDerivativeEntity>;
  return {
    delivery: new PdfDeliveryService(new ConfigService(), bindings, storage, repo, {} as Repository<FileEntity>, {} as Repository<FileVersionEntity>, options.installed === false ? undefined : { revision: 'v1', render: async () => undefined }),
    originalReads: () => originalReads,
  };
}

describe('required PDF delivery', () => {
  it('retains policy and fails closed when the renderer is removed', async () => {
    const context = service({ installed: false });
    await expect(context.delivery.resolve(file, version, 'user')).rejects.toMatchObject({ response: { errorCode: 'WATERMARK_UNAVAILABLE' } });
    expect(context.originalReads()).toBe(0);
  });

  it('uses the derivative size and never falls back when storage is unavailable', async () => {
    expect(await service({ cached: true }).delivery.resolve(file, version, 'user')).toEqual({ storageKey: 'watermarked.pdf', sizeBytes: '150', processed: true });
    const context = service({ cached: true, missing: true });
    await expect(context.delivery.resolve(file, version, 'user')).rejects.toMatchObject({ response: { errorCode: 'WATERMARK_UNAVAILABLE' } });
    expect(context.originalReads()).toBe(0);
  });

  it('blocks invalid policy, pending scans, unpromoted versions and oversized PDFs', async () => {
    await expect(service({ config: { watermarkText: '' } }).delivery.resolve(file, version, 'user')).rejects.toMatchObject({ response: { errorCode: 'WATERMARK_POLICY_INVALID' } });
    await expect(service().delivery.resolve({ ...file, antivirusScanStatus: AntivirusScanStatus.PENDING }, version, 'user')).rejects.toMatchObject({ response: { errorCode: 'WATERMARK_SOURCE_UNAVAILABLE' } });
    await expect(service().delivery.resolve(file, { ...version, storageKey: 'staging/upload' }, 'user')).rejects.toMatchObject({ response: { errorCode: 'WATERMARK_SOURCE_UNAVAILABLE' } });
    await expect(service().delivery.resolve(file, { ...version, sizeBytes: String(33 * 1024 * 1024) }, 'user')).rejects.toMatchObject({ response: { errorCode: 'WATERMARK_PDF_TOO_LARGE' } });
  });

  it('leaves unprotected and non-PDF delivery unchanged', async () => {
    expect((await service({ enabled: false }).delivery.resolve(file, version, 'user')).processed).toBe(false);
    expect((await service().delivery.resolve({ ...file, name: 'file.txt', extension: 'txt' }, { ...version, mimeType: 'text/plain' }, 'user')).processed).toBe(false);
  });

  it('partitions cache identity by workspace, version, audience, template and renderer', () => {
    const policy = { text: 'CONFIDENTIAL', opacity: 30 };
    const ids = [
      derivativeId('w', 'v', 'u', policy, 'r'), derivativeId('w2', 'v', 'u', policy, 'r'),
      derivativeId('w', 'v2', 'u', policy, 'r'), derivativeId('w', 'v', 'public:link', policy, 'r'),
      derivativeId('w', 'v', 'u', { ...policy, text: 'INTERNAL' }, 'r'), derivativeId('w', 'v', 'u', policy, 'r2'),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });
});
