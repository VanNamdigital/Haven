import { describe, expect, it } from '@jest/globals';
import { isDeclaredMimeCompatible, resolveFileCapabilities } from './file-capabilities';

describe('file capabilities registry', () => {
  it('allows CAD/BIM/3D uploads even when browser reports octet-stream', () => {
    for (const fileName of ['site.dwg', 'model.rvt', 'coord.ifc', 'mesh.stl', 'scan.e57', 'cloud.xyz']) {
      const capabilities = resolveFileCapabilities({
        fileName,
        mimeType: 'application/octet-stream',
      });

      expect(capabilities.uploadAllowed).toBe(true);
      expect(capabilities.previewKind).toBe(
        fileName.endsWith('.dwg') ? 'cad' : fileName.endsWith('.ifc') ? 'model' : 'unsupported',
      );
    }
  });

  it('separates upload, preview and conversion capabilities', () => {
    const dwg = resolveFileCapabilities({ fileName: 'layout.dwg', mimeType: 'application/octet-stream' });
    expect(dwg.uploadAllowed).toBe(true);
    expect(dwg.previewSupported).toBe(true);
    expect(dwg.previewKind).toBe('cad');
    expect(dwg.conversionSupported).toBe(true);
    expect(dwg.conversionStatus).toBe('ready');
    expect(dwg.conversionEngine).toBe('dwg-dxf');

    const dxf = resolveFileCapabilities({ fileName: 'layout.dxf', mimeType: 'application/dxf' });
    expect(dxf.uploadAllowed).toBe(true);
    expect(dxf.previewSupported).toBe(true);
    expect(dxf.previewKind).toBe('cad');
    expect(dxf.conversionSupported).toBe(false);
    expect(dxf.conversionStatus).toBe('not_required');

    const ifc = resolveFileCapabilities({ fileName: 'model.ifc', mimeType: 'application/octet-stream' });
    expect(ifc.uploadAllowed).toBe(true);
    expect(ifc.previewSupported).toBe(true);
    expect(ifc.conversionSupported).toBe(true);
    expect(ifc.conversionEngine).toBe('ifc-xkt');
  });

  it('keeps CAD extensions out of generic image preview even when MIME looks image-like', () => {
    const dwg = resolveFileCapabilities({
      fileName: 'layout.dwg',
      mimeType: 'application/octet-stream',
      detectedMimeType: 'image/vnd.dwg',
    });

    expect(dwg.uploadAllowed).toBe(true);
    expect(dwg.previewSupported).toBe(true);
    expect(dwg.previewKind).toBe('cad');
    expect(dwg.conversionStatus).toBe('ready');
  });

  it('accepts unknown declared MIME when magic bytes identify a supported document', () => {
    expect(isDeclaredMimeCompatible('drawing.pdf', 'application/octet-stream', 'application/pdf')).toBe(true);
    const capabilities = resolveFileCapabilities({
      fileName: 'drawing.pdf',
      mimeType: 'application/octet-stream',
      detectedMimeType: 'application/pdf',
    });

    expect(capabilities.effectiveMimeType).toBe('application/pdf');
    expect(capabilities.previewKind).toBe('pdf');
  });

  it('rejects dangerous extensions and executable magic-byte mismatches', () => {
    expect(resolveFileCapabilities({ fileName: 'malware.exe', mimeType: 'application/octet-stream' }).uploadAllowed).toBe(false);
    expect(isDeclaredMimeCompatible('invoice.pdf', 'application/pdf', 'application/x-msdownload')).toBe(false);
  });

  it('returns explicit unsupported preview metadata for unknown file types', () => {
    const capabilities = resolveFileCapabilities({ fileName: 'part.custombin', mimeType: 'application/octet-stream' });
    expect(capabilities.uploadAllowed).toBe(true);
    expect(capabilities.previewSupported).toBe(false);
    expect(capabilities.previewKind).toBe('unsupported');
    expect(capabilities.previewUnsupportedReason).toContain('File');
  });
});
