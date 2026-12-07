import { Global, Injectable, Module } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { PDF_WATERMARK_RENDERER, PdfWatermarkRenderer } from '@platform/ports/pdf-watermark.port';

const execFileAsync = promisify(execFile);

// Runs in a bounded child process, never in the HTTP request event loop.
const renderScript = `
const fs = require('node:fs');
const { PDFDocument, rgb } = require(process.argv[1]);
(async () => {
  const doc = await PDFDocument.load(fs.readFileSync(process.argv[2]));
  if (doc.getPageCount() > 500 || doc.getPageCount() === 0) throw new Error('PDF page limit exceeded');
  doc.registerFontkit(require(process.argv[6]));
  const bytes = fs.readFileSync(process.argv[7]);
  const sourceFont = require(process.argv[6]).create(bytes);
  if ([...process.argv[4]].some(c => !sourceFont.hasGlyphForCodePoint(c.codePointAt(0)))) throw new Error('Unsupported glyph');
  const font = await doc.embedFont(bytes, { subset: true });
  const text = process.argv[4];
  for (const page of doc.getPages()) {
    const box = page.getCropBox();
    const chunks = text.split(' | ');
    const lineHeight = Math.min(36, box.height * 0.6 / Math.max(1, chunks.length));
    for (const [line, value] of chunks.entries()) {
      const size = Math.min(32, lineHeight * 0.8, (box.width * 0.8) / Math.max(1, font.widthOfTextAtSize(value, 1)));
      page.drawText(value, { x: box.x + (box.width - font.widthOfTextAtSize(value, size)) / 2,
        y: box.y + box.height / 2 + (chunks.length - 1) * lineHeight / 2 - line * lineHeight, font, size, color: rgb(0.35, 0.35, 0.35), opacity: Number(process.argv[5]) / 100 });
    }
  }
  fs.writeFileSync(process.argv[3], await doc.save());
})().catch(() => { process.stderr.write('PDF watermark rendering failed'); process.exit(1); });
`;

@Injectable()
export class PdfRenderer implements PdfWatermarkRenderer {
  readonly revision = 'pdf-lib-1.17.1-noto-2c76254f-lines-v3';

  async render(input: string, output: string, text: string, opacity: number): Promise<void> {
    if (!text.trim() || [...text].length > 1200 || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(text) || ![20, 30, 40, 50].includes(opacity)) throw new Error('Invalid watermark configuration');
    const bundledFont = path.join(__dirname, 'fonts/NotoSansCJKsc-Regular.otf');
    const font = existsSync(bundledFont)
      ? bundledFont
      : path.resolve(__dirname, '../../../../../../plugins/pdf-watermark/backend/fonts/NotoSansCJKsc-Regular.otf');
    if (createHash('sha256').update(readFileSync(font)).digest('hex') !== '2c76254f6fc379fddfce0a7e84fb5385bb135d3e399294f6eeb6680d0365b74b') throw new Error('Watermark font integrity check failed');
    await execFileAsync(process.execPath, ['--max-old-space-size=256', '-e', renderScript, require.resolve('pdf-lib'), input, output, text, String(opacity), require.resolve('@pdf-lib/fontkit'), font], {
      timeout: 30_000, maxBuffer: 4096, windowsHide: true,
    });
  }
}

@Global()
@Module({ providers: [{ provide: PDF_WATERMARK_RENDERER, useClass: PdfRenderer }], exports: [PDF_WATERMARK_RENDERER] })
export default class PdfWatermarkPluginModule {}
