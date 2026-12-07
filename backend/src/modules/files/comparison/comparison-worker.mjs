import { readFile, writeFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
const require = createRequire(import.meta.url);
const exec = promisify(execFile);
const [mode, leftPath, rightPath, outputPath, leftType, rightType] = process.argv.slice(2);
const LIMIT = 32 * 1024 * 1024;
for (const input of [leftPath, rightPath]) if ((await stat(input)).size > LIMIT) throw new Error('Comparison input exceeds 32 MiB');

async function visual() {
  const sharp = require('sharp'); sharp.cache(false); sharp.concurrency(1);
  const prepare = async (input, mime) => {
    if (mime === 'application/pdf') {
      const { stdout } = await exec('pdfinfo', [input], { timeout: 15000, maxBuffer: 16384, windowsHide: true });
      const pages = Number(stdout.match(/^Pages:\s+(\d+)/m)?.[1]);
      if (!Number.isInteger(pages) || pages < 1 || pages > 20) throw new Error('Visual comparison supports PDFs with 1–20 pages');
      const result = [];
      for (let page = 1; page <= pages; page++) {
        const prefix = `${input}-page-${page}`;
        await exec('pdftoppm', ['-f', String(page), '-l', String(page), '-singlefile', '-scale-to', '1024', '-png', input, prefix], { timeout: 15000, maxBuffer: 4096, windowsHide: true });
        result.push(`${prefix}.png`);
      }
      return result;
    }
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) throw new Error('Visual comparison supports PDF, PNG, JPEG and WebP');
    return [input];
  };
  const left = await prepare(leftPath, leftType); const right = await prepare(rightPath, rightType);
  const render = async input => {
    if (!input) return null;
    return sharp(input, { limitInputPixels: 16_777_216, failOn: 'warning', animated: false }).flatten({ background: '#fff' }).resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  };
  const pages = [];
  for (let page = 0; page < Math.max(left.length, right.length); page++) {
    const l = await render(left[page]); const r = await render(right[page]);
    const width = Math.max(l?.info.width ?? 0, r?.info.width ?? 0); const height = Math.max(l?.info.height ?? 0, r?.info.height ?? 0);
    const pixels = Buffer.alloc(width * height * 3, 255); let changed = 0;
    const pixel = (image, x, y) => !image || x >= image.info.width || y >= image.info.height ? null : image.data.subarray((y * image.info.width + x) * 3, (y * image.info.width + x) * 3 + 3);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const a = pixel(l, x, y); const b = pixel(r, x, y); const offset = (y * width + x) * 3;
      if (!a || !b || a.some((value, index) => Math.abs(value - b[index]) > 16)) {
        changed++; pixels[offset] = !b ? 230 : !a ? 30 : 240; pixels[offset + 1] = !a ? 170 : 40; pixels[offset + 2] = !a ? 80 : 40;
      } else { const grey = Math.round((b[0] + b[1] + b[2]) / 3); pixels.fill(Math.round(128 + grey / 2), offset, offset + 3); }
    }
    const overlay = await sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer();
    pages.push({ page: page + 1, width, height, changedPixels: changed, changedRatio: changed / (width * height), overlay: `data:image/png;base64,${overlay.toString('base64')}`, added: !l, removed: !r });
  }
  return { visual: { algorithm: 'raster-rgb-threshold-16', maxDimension: 1024, leftPages: left.length, rightPages: right.length, pages } };
}

async function geometry(bytes, format) {
  const triangles = [];
  const add = vertices => {
    if (triangles.length >= 200000 || vertices.some(v => v.some(n => !Number.isFinite(n) || Math.abs(n) > 1e12))) throw new Error('Invalid or excessive geometry');
    const coordinates = vertices.map(v => v.map(n => Math.round(n * 1e5) / 1e5));
    const key = createHash('sha256').update(JSON.stringify([...coordinates].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))))).digest('hex');
    triangles.push({ key, vertices: coordinates });
  };
  if (format === 'obj') {
    const vertices = [];
    for (const raw of bytes.toString('utf8').split(/\r?\n/)) {
      const line = raw.trim();
      if (line.startsWith('v ')) { const v = line.split(/\s+/).slice(1, 4).map(Number); if (v.length !== 3 || v.some(n => !Number.isFinite(n))) throw new Error('Invalid OBJ vertex'); vertices.push(v); if (vertices.length > 600000) throw new Error('OBJ vertex limit exceeded'); }
      else if (line.startsWith('f ')) {
        const polygon = line.split(/\s+/).slice(1).map(token => { const index = Number(token.split('/')[0]); if (!Number.isInteger(index) || index === 0) throw new Error('Invalid OBJ face'); const v = vertices[index > 0 ? index - 1 : vertices.length + index]; if (!v) throw new Error('OBJ face refers to a missing vertex'); return v; });
        if (polygon.length < 3 || polygon.length > 64) throw new Error('OBJ face limit exceeded');
        for (let i = 1; i < polygon.length - 1; i++) add([polygon[0], polygon[i], polygon[i + 1]]);
      }
    }
  } else if (format === 'stl') {
    const count = bytes.length >= 84 ? bytes.readUInt32LE(80) : 0;
    if (84 + count * 50 === bytes.length && count > 0) {
      if (count > 200000) throw new Error('STL triangle limit exceeded');
      for (let i = 0; i < count; i++) add([0, 1, 2].map(v => [0, 1, 2].map(axis => bytes.readFloatLE(84 + i * 50 + 12 + v * 12 + axis * 4))));
    } else {
      let face = [];
      for (const match of bytes.toString('utf8').matchAll(/\bvertex\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)/g)) {
        face.push(match.slice(1).map(Number)); if (face.length === 3) { add(face); face = []; }
      }
      if (face.length) throw new Error('Incomplete STL triangle');
    }
  } else if (format === 'ifc') {
    const { IfcAPI } = require('web-ifc');
    const api = new IfcAPI(); api.SetWasmPath(path.dirname(require.resolve('web-ifc')) + path.sep, true);
    await api.Init(); const model = api.OpenModel(new Uint8Array(bytes), { COORDINATE_TO_ORIGIN: false });
    try {
      api.StreamAllMeshes(model, mesh => {
        try {
          for (let index = 0; index < mesh.geometries.size(); index++) {
            const placed = mesh.geometries.get(index); const shape = api.GetGeometry(model, placed.geometryExpressID);
            try {
              const vertices = api.GetVertexArray(shape.GetVertexData(), shape.GetVertexDataSize());
              const indices = api.GetIndexArray(shape.GetIndexData(), shape.GetIndexDataSize());
              const t = placed.flatTransformation;
              const point = index => { const x = vertices[index * 6]; const y = vertices[index * 6 + 1]; const z = vertices[index * 6 + 2]; return [t[0] * x + t[4] * y + t[8] * z + t[12], t[1] * x + t[5] * y + t[9] * z + t[13], t[2] * x + t[6] * y + t[10] * z + t[14]]; };
              for (let triangle = 0; triangle + 2 < indices.length; triangle += 3) add([point(indices[triangle]), point(indices[triangle + 1]), point(indices[triangle + 2])]);
            } finally { shape.delete(); }
          }
        } finally { mesh.delete?.(); }
      });
    } finally { api.CloseModel(model); api.Dispose?.(); }
  } else throw new Error('Geometric comparison supports OBJ, STL and IFC');
  if (!triangles.length) throw new Error('Model contains no supported triangles');
  return triangles;
}

async function geometric() {
  const left = await geometry(await readFile(leftPath), leftType); const right = await geometry(await readFile(rightPath), rightType);
  const group = triangles => { const result = new Map(); for (const triangle of triangles) { const group = result.get(triangle.key) ?? []; group.push(triangle.vertices); result.set(triangle.key, group); } return result; };
  const l = group(left); const r = group(right); let unchanged = 0; const removed = []; const added = [];
  for (const [key, values] of l) { const common = Math.min(values.length, r.get(key)?.length ?? 0); unchanged += common; for (let index = common; index < values.length; index++) removed.push(values[index]); }
  for (const [key, values] of r) for (let index = Math.min(values.length, l.get(key)?.length ?? 0); index < values.length; index++) added.push(values[index]);
  return { geometry: { algorithm: 'triangle-multiset-world-coordinates', tolerance: 0.00001, units: 'native', leftTriangles: left.length, rightTriangles: right.length, unchangedTriangles: unchanged, addedTriangles: added.length, removedTriangles: removed.length, added: added.slice(0, 1000), removed: removed.slice(0, 1000), truncatedOverlay: added.length > 1000 || removed.length > 1000 } };
}

async function rarManifest(input) {
  const { createExtractorFromData } = require('node-unrar-js');
  const bytes = await readFile(input);
  const extractor = await createExtractorFromData({ data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
  const list = extractor.getFileList();
  if (list.arcHeader.flags.headerEncrypted || list.arcHeader.flags.volume) throw new Error('Encrypted or multipart RAR is unsupported');
  const entries = []; let size = 0; let headerCount = 0; const names = new Set();
  // Manifest-only parsing never extracts to the filesystem or decompresses members.
  for (const header of list.fileHeaders) {
    if (++headerCount > 500) throw new Error('RAR entry limit exceeded');
    if (header.flags.encrypted || /[\\:\x00-\x1f]/.test(header.name) || header.name.startsWith('/') || header.name.split('/').some(part => part === '..' || part === '.') || names.has(header.name)) throw new Error('Unsafe, encrypted or duplicate RAR entry');
    names.add(header.name);
    size += header.unpSize;
    if (!Number.isSafeInteger(header.unpSize) || header.unpSize < 0 || size > 128 * 1024 * 1024 || header.unpSize > Math.max(1, header.packSize) * 1000) throw new Error('RAR declared expansion limit exceeded');
    if (!header.flags.directory) entries.push({ name: header.name, compressedSize: header.packSize, uncompressedSize: header.unpSize, crc32: header.crc >>> 0 });
  }
  return entries;
}
async function rar() {
  const left = await rarManifest(leftPath); const right = await rarManifest(rightPath);
  const l = new Map(left.map(entry => [entry.name, entry])); const r = new Map(right.map(entry => [entry.name, entry]));
  const addedEntries = right.filter(entry => !l.has(entry.name)); const removedEntries = left.filter(entry => !r.has(entry.name));
  const changedEntries = right.filter(entry => l.has(entry.name) && (l.get(entry.name).crc32 !== entry.crc32 || l.get(entry.name).uncompressedSize !== entry.uncompressedSize)).map(entry => ({ name: entry.name, left: l.get(entry.name), right: entry }));
  return { archive: { leftEntryCount: left.length, rightEntryCount: right.length, commonEntryCount: right.length - addedEntries.length, addedEntries, removedEntries, changedEntries, truncated: false, comparisonBasis: 'RAR header CRC32 and uncompressed size' } };
}
try {
  const result = mode === 'visual' ? await visual() : mode === 'geometric' ? await geometric() : mode === 'rar' ? await rar() : (() => { throw new Error('Unsupported comparison mode'); })();
  const json = JSON.stringify(result);
  if (Buffer.byteLength(json) > 8 * 1024 * 1024) throw new Error('Comparison artifact exceeds 8 MiB');
  await writeFile(outputPath, json);
} catch (error) { process.stderr.write(error instanceof Error ? error.message : 'Comparison failed'); process.exitCode = 1; }
