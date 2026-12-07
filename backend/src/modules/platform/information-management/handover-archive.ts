import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';

export type ArchiveEntry = {
  path: string;
  size: number;
  checksum?: string;
  open: () => Promise<Readable>;
};
export function tarHeader(path: string, size: number): Buffer {
  if (
    !/^[a-zA-Z0-9_.\/-]+$/.test(path) ||
    path.includes('..') ||
    path.startsWith('/') ||
    path.length > 100 ||
    !Number.isSafeInteger(size) ||
    size < 0
  )
    throw new Error('Invalid archive entry.');
  const header = Buffer.alloc(512);
  header.write(path, 0, 100, 'ascii');
  header.write('0000644\0', 100);
  header.write('0000000\0', 108);
  header.write('0000000\0', 116);
  if (size < 8_589_934_592) header.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
  else {
    let remainder = BigInt(size);
    for (let index = 135; index >= 124; index--) {
      header[index] = Number(remainder & 255n);
      remainder >>= 8n;
    }
    header[124] |= 128;
  }
  header.write('00000000000\0', 136);
  header.fill(32, 148, 156);
  header[156] = 48;
  header.write('ustar\0', 257);
  header.write('00', 263);
  const sum = header.reduce((total, byte) => total + byte, 0);
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  return header;
}

/** Backpressure-aware archive with validation of every native binary. */
export function handoverArchive(manifest: unknown, entries: ArchiveEntry[]): Readable {
  const json = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
  return Readable.from(
    (async function* () {
      yield tarHeader('manifest.json', json.length);
      yield json;
      if (json.length % 512) yield Buffer.alloc(512 - (json.length % 512));
      for (const entry of entries) {
        yield tarHeader(entry.path, entry.size);
        const digest = createHash('sha256');
        let received = 0;
        const stream = await entry.open();
        try {
          for await (const raw of stream) {
            const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
            received += chunk.length;
            if (received > entry.size) throw new Error('Handover binary exceeds the pinned size.');
            digest.update(chunk);
            yield chunk;
          }
        } finally {
          stream.destroy();
        }
        if (received !== entry.size || (entry.checksum && digest.digest('hex') !== entry.checksum))
          throw new Error('Handover binary checksum or size mismatch.');
        if (received % 512) yield Buffer.alloc(512 - (received % 512));
      }
      yield Buffer.alloc(1024);
    })(),
  );
}
