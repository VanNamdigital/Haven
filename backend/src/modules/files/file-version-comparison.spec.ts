import { describe, expect, it } from '@jest/globals';
import {
  compareArchiveManifests,
  compareTextLines,
  extractVersionTextSnapshot,
  parseArchiveManifest,
  resolveVersionComparisonPlan,
} from './file-version-comparison';

describe('file version comparison helpers', () => {
  it('selects line comparison for text-like versions', () => {
    const plan = resolveVersionComparisonPlan({
      leftFileName: 'notes.md',
      leftMimeType: 'text/markdown',
      rightFileName: 'notes.md',
      rightMimeType: 'text/markdown',
    });

    expect(plan.mode).toBe('text_line');
    expect(plan.contentRequired).toBe(true);
    expect(plan.compatible).toBe(true);
  });

  it('selects archive manifest comparison for zip-like archives', () => {
    const plan = resolveVersionComparisonPlan({
      leftFileName: 'package.zip',
      leftMimeType: 'application/zip',
      rightFileName: 'package.zip',
      rightMimeType: 'application/zip',
    });

    expect(plan.mode).toBe('archive_manifest');
    expect(plan.contentRequired).toBe(true);
  });

  it('selects actual geometry comparison for IFC model versions', () => {
    const plan = resolveVersionComparisonPlan({
      leftFileName: 'tower.ifc',
      leftMimeType: 'application/octet-stream',
      rightFileName: 'tower.ifc',
      rightMimeType: 'application/octet-stream',
    });

    expect(plan.mode).toBe('geometric_content');
    expect(plan.leftKind).toBe('model');
  });

  it('selects raster comparison for PDF versions', () => {
    const plan = resolveVersionComparisonPlan({
      leftFileName: 'contract.pdf',
      leftMimeType: 'application/pdf',
      rightFileName: 'contract.pdf',
      rightMimeType: 'application/pdf',
    });

    expect(plan.mode).toBe('visual_content');
    expect(plan.contentRequired).toBe(true);
    expect(plan.contentLimitBytes).toBeGreaterThan(0);
  });

  it('diffs text lines with insertions and removals', () => {
    const diff = compareTextLines('alpha\nbeta\ngamma', 'alpha\nbeta 2\ngamma\ndelta');

    expect(diff.algorithm).toBe('lcs');
    expect(diff.unchangedLines).toBe(2);
    expect(diff.addedLines).toBe(2);
    expect(diff.removedLines).toBe(1);
    expect(diff.sample.map((item) => item.type)).toEqual(['removed', 'added', 'added']);
  });

  it('compares archive entry manifests', () => {
    const left = {
      readable: true,
      truncated: false,
      entries: [
        { name: 'a.txt', compressedSize: 5, uncompressedSize: 5 },
        { name: 'b.txt', compressedSize: 4, uncompressedSize: 4 },
      ],
    };
    const right = {
      readable: true,
      truncated: false,
      entries: [
        { name: 'a.txt', compressedSize: 8, uncompressedSize: 8 },
        { name: 'c.txt', compressedSize: 3, uncompressedSize: 3 },
      ],
    };

    const comparison = compareArchiveManifests(left, right);

    expect(comparison.addedEntries.map((entry) => entry.name)).toEqual(['c.txt']);
    expect(comparison.removedEntries.map((entry) => entry.name)).toEqual(['b.txt']);
    expect(comparison.changedEntries.map((entry) => entry.name)).toEqual(['a.txt']);
    expect(comparison.commonEntryCount).toBe(1);
  });

  it('parses a minimal stored zip local-file header', () => {
    const name = Buffer.from('hello.txt');
    const content = Buffer.from('hello');
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(0, 6);
    header.writeUInt32LE(content.byteLength, 18);
    header.writeUInt32LE(content.byteLength, 22);
    header.writeUInt16LE(name.byteLength, 26);
    header.writeUInt16LE(0, 28);

    const parsed = parseArchiveManifest(Buffer.concat([header, name, content]));

    expect(parsed.readable).toBe(true);
    expect(parsed.entries).toEqual([{ name: 'hello.txt', compressedSize: 5, uncompressedSize: 5 }]);
  });

  it('extracts stored version text snapshots for document comparison', () => {
    const snapshot = extractVersionTextSnapshot({
      custom: 'value',
      extractedText: 'Clause 1\nClause 2 revised',
      extractedTextLength: 25,
    });

    expect(snapshot).toEqual({
      text: 'Clause 1\nClause 2 revised',
      length: 25,
      source: 'metadataSnapshot.extractedText',
    });
  });

  it('ignores blank extracted text snapshots', () => {
    expect(
      extractVersionTextSnapshot({
        extractedText: '   \n\t',
        extractedTextLength: 5,
      }),
    ).toBeNull();
  });
});
