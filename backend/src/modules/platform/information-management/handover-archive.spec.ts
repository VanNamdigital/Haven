import { describe, expect, it } from '@jest/globals';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { handoverArchive, tarHeader } from './handover-archive';

async function collect(stream: Readable) {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}
describe('native handover archive', () => {
  it('contains the independent manifest and byte-identical binaries', async () => {
    const binary = Buffer.from('IFC native information');
    const checksum = createHash('sha256').update(binary).digest('hex');
    const tar = await collect(
      handoverArchive({ revision: 'C01' }, [
        {
          path: 'files/version.ifc',
          size: binary.length,
          checksum,
          open: async () => Readable.from([binary]),
        },
      ]),
    );
    expect(tar.subarray(0, 13).toString()).toBe('manifest.json');
    expect(tar.toString()).toContain('"revision": "C01"');
    expect(tar.toString()).toContain('IFC native information');
    expect(tar.length % 512).toBe(0);
  });
  it.each(['../escape', '/absolute', 'file\nname', 'files/a/../../escape'])(
    'rejects unsafe path %s',
    (path) => {
      expect(() => tarHeader(path, 1)).toThrow('Invalid archive');
    },
  );
  it('supports native models larger than the traditional tar octal size', () => {
    expect(tarHeader('files/model.ifc', 10_000_000_000)[124] & 128).toBe(128);
  });
  it('terminates a corrupt binary archive instead of reporting success', async () => {
    await expect(
      collect(
        handoverArchive({}, [
          {
            path: 'files/file.pdf',
            size: 3,
            checksum: '0'.repeat(64),
            open: async () => Readable.from([Buffer.from('abc')]),
          },
        ]),
      ),
    ).rejects.toThrow('checksum');
    await expect(
      collect(
        handoverArchive({}, [
          {
            path: 'files/file.pdf',
            size: 4,
            open: async () => Readable.from([Buffer.from('abc')]),
          },
        ]),
      ),
    ).rejects.toThrow('size');
  });
});
