import {
  PreviewKind,
  normalizeExtensionFromName,
  normalizeMimeType,
  resolveFileCapabilities,
  technicalModelExtensions,
} from './file-capabilities';

type VersionComparisonMode =
  | 'visual_content'
  | 'geometric_content'
  | 'rar_manifest'
  | 'text_line'
  | 'archive_manifest'
  | 'document_text'
  | 'cad_model_metadata'
  | 'media_metadata'
  | 'binary_metadata';

export type VersionComparisonPlan = {
  mode: VersionComparisonMode;
  label: string;
  compatible: boolean;
  leftKind: PreviewKind;
  rightKind: PreviewKind;
  contentRequired: boolean;
  contentLimitBytes: number;
  reason: string;
  leftContentType?: string;
  rightContentType?: string;
};

type TextDiffOperation = {
  type: 'added' | 'removed';
  lineNumber: number;
  text: string;
};

type TextLineComparison = {
  algorithm: 'lcs' | 'position';
  leftLineCount: number;
  rightLineCount: number;
  unchangedLines: number;
  addedLines: number;
  removedLines: number;
  changedLines: number;
  sample: TextDiffOperation[];
  truncated: boolean;
};

type ArchiveEntrySummary = {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
};

type ArchiveManifestParseResult = {
  entries: ArchiveEntrySummary[];
  truncated: boolean;
  readable: boolean;
};

type ArchiveManifestComparison = {
  leftEntryCount: number;
  rightEntryCount: number;
  addedEntries: ArchiveEntrySummary[];
  removedEntries: ArchiveEntrySummary[];
  changedEntries: Array<{
    name: string;
    left: ArchiveEntrySummary;
    right: ArchiveEntrySummary;
  }>;
  commonEntryCount: number;
  truncated: boolean;
};

const TEXT_CONTENT_LIMIT_BYTES = 1024 * 1024;
const ARCHIVE_CONTENT_LIMIT_BYTES = 2 * 1024 * 1024;
const DOCUMENT_TEXT_CONTENT_LIMIT_BYTES = 500_000;
const MAX_TEXT_DIFF_SAMPLE = 80;
const MAX_LCS_CELLS = 250_000;
const MAX_ARCHIVE_ENTRIES = 500;

const textComparableExtensions = new Set([
  'txt',
  'md',
  'csv',
  'json',
  'xml',
  'yaml',
  'yml',
  'log',
  'html',
  'css',
  'js',
  'jsx',
  'ts',
  'tsx',
  'sql',
]);

const archiveManifestExtensions = new Set(['zip', 'jar', 'war', 'ear']);
const documentTextKinds = new Set<PreviewKind>(['pdf', 'office']);
const mediaKinds = new Set<PreviewKind>(['image', 'video', 'audio']);

function isTextComparable(fileName: string, mimeType: string): boolean {
  const extension = normalizeExtensionFromName(fileName);
  const normalizedMime = normalizeMimeType(mimeType);
  return textComparableExtensions.has(extension) || normalizedMime.startsWith('text/');
}

function isArchiveManifestComparable(fileName: string): boolean {
  return archiveManifestExtensions.has(normalizeExtensionFromName(fileName));
}

function isCadOrModel(fileName: string, kind: PreviewKind): boolean {
  return (
    kind === 'cad' ||
    kind === 'model' ||
    technicalModelExtensions.has(normalizeExtensionFromName(fileName))
  );
}

function sameMode(left: boolean, right: boolean): boolean {
  return left && right;
}

export function resolveVersionComparisonPlan(input: {
  leftFileName: string;
  leftMimeType: string;
  rightFileName: string;
  rightMimeType: string;
}): VersionComparisonPlan {
  const leftCapabilities = resolveFileCapabilities({
    fileName: input.leftFileName,
    mimeType: input.leftMimeType,
  });
  const rightCapabilities = resolveFileCapabilities({
    fileName: input.rightFileName,
    mimeType: input.rightMimeType,
  });
  const leftKind = leftCapabilities.previewKind;
  const rightKind = rightCapabilities.previewKind;
  const leftExtension = normalizeExtensionFromName(input.leftFileName);
  const rightExtension = normalizeExtensionFromName(input.rightFileName);
  if (leftExtension === 'rar' && rightExtension === 'rar') return {
    mode: 'rar_manifest', label: 'RAR manifest diff', compatible: true, leftKind, rightKind,
    contentRequired: true, contentLimitBytes: 32 * 1024 * 1024, reason: 'RAR4/RAR5 headers are compared by path, CRC32 and uncompressed size in a bounded worker.', leftContentType: 'rar', rightContentType: 'rar',
  };
  const geometryTypes = new Set(['obj', 'stl', 'ifc']);
  if (geometryTypes.has(leftExtension) && leftExtension === rightExtension) return {
    mode: 'geometric_content', label: '3D geometry diff', compatible: true, leftKind, rightKind,
    contentRequired: true, contentLimitBytes: 32 * 1024 * 1024, reason: 'OBJ/STL/IFC triangle geometry is compared in model coordinates with 0.00001-unit tolerance; changed triangles are shown as additions/removals. IFC placements are applied without origin recentering.', leftContentType: leftExtension, rightContentType: rightExtension,
  };
  const visualType = (extension: string, mime: string) => extension === 'pdf' ? 'application/pdf' : ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' } as Record<string, string>)[extension] ?? mime;
  const leftVisualType = visualType(leftExtension, input.leftMimeType);
  const rightVisualType = visualType(rightExtension, input.rightMimeType);
  const visualTypes = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
  if (visualTypes.has(leftVisualType) && visualTypes.has(rightVisualType)) return {
    mode: 'visual_content', label: 'PDF/image visual diff', compatible: true, leftKind, rightKind,
    contentRequired: true, contentLimitBytes: 32 * 1024 * 1024, reason: 'Rendered pages are compared at up to 1024 pixels per dimension. Red marks changed/removed pixels; green marks added pages or regions. PDF limit: 20 pages.', leftContentType: leftVisualType, rightContentType: rightVisualType,
  };
  const leftText = isTextComparable(input.leftFileName, input.leftMimeType);
  const rightText = isTextComparable(input.rightFileName, input.rightMimeType);
  if (sameMode(leftText, rightText)) {
    return {
      mode: 'text_line',
      label: 'Text line diff',
      compatible: true,
      leftKind,
      rightKind,
      contentRequired: true,
      contentLimitBytes: TEXT_CONTENT_LIMIT_BYTES,
      reason: 'Both versions are text-like, so line-level comparison is available.',
    };
  }

  const leftArchive = isArchiveManifestComparable(input.leftFileName);
  const rightArchive = isArchiveManifestComparable(input.rightFileName);
  if (sameMode(leftArchive, rightArchive)) {
    return {
      mode: 'archive_manifest',
      label: 'Archive manifest diff',
      compatible: true,
      leftKind,
      rightKind,
      contentRequired: true,
      contentLimitBytes: ARCHIVE_CONTENT_LIMIT_BYTES,
      reason: 'Both versions are ZIP-style archives, so file lists can be compared.',
    };
  }

  if (documentTextKinds.has(leftKind) && documentTextKinds.has(rightKind)) {
    return {
      mode: 'document_text',
      label: 'Document text/metadata diff',
      compatible: true,
      leftKind,
      rightKind,
      contentRequired: false,
      contentLimitBytes: DOCUMENT_TEXT_CONTENT_LIMIT_BYTES,
      reason:
        'Document formats are compared by extracted text when available, otherwise by version metadata.',
    };
  }

  if (isCadOrModel(input.leftFileName, leftKind) && isCadOrModel(input.rightFileName, rightKind)) {
    return {
      mode: 'cad_model_metadata',
      label: 'CAD/BIM metadata diff',
      compatible: true,
      leftKind,
      rightKind,
      contentRequired: false,
      contentLimitBytes: 0,
      reason: 'CAD/BIM/model versions are compared by storage metadata and processing metadata.',
    };
  }

  if (mediaKinds.has(leftKind) && mediaKinds.has(rightKind)) {
    return {
      mode: 'media_metadata',
      label: 'Media metadata diff',
      compatible: true,
      leftKind,
      rightKind,
      contentRequired: false,
      contentLimitBytes: 0,
      reason: 'Media versions are compared by size, MIME type and checksum metadata.',
    };
  }

  return {
    mode: 'binary_metadata',
    label: 'Binary metadata diff',
    compatible: leftKind === rightKind,
    leftKind,
    rightKind,
    contentRequired: false,
    contentLimitBytes: 0,
    reason:
      leftKind === rightKind
        ? 'No specialized comparator is configured for this type, so metadata comparison is used.'
        : 'The selected file types differ, so metadata comparison is used.',
  };
}

function splitLines(value: string): string[] {
  if (!value) return [];
  return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
}

type VersionTextSnapshot = {
  text: string;
  length: number;
  source: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function extractVersionTextSnapshot(
  metadataSnapshot: Record<string, unknown> | null | undefined,
): VersionTextSnapshot | null {
  const snapshot = asRecord(metadataSnapshot);
  if (!snapshot) return null;

  if (typeof snapshot.extractedText === 'string') {
    if (snapshot.extractedText.trim().length === 0) return null;
    return {
      text: snapshot.extractedText,
      length: snapshot.extractedText.length,
      source: 'metadataSnapshot.extractedText',
    };
  }

  const documentText = asRecord(snapshot.documentText);
  if (typeof documentText?.text === 'string') {
    if (documentText.text.trim().length === 0) return null;
    return {
      text: documentText.text,
      length: documentText.text.length,
      source: 'metadataSnapshot.documentText.text',
    };
  }

  const textExtraction = asRecord(snapshot.textExtraction);
  if (typeof textExtraction?.text === 'string') {
    if (textExtraction.text.trim().length === 0) return null;
    return {
      text: textExtraction.text,
      length: textExtraction.text.length,
      source: 'metadataSnapshot.textExtraction.text',
    };
  }

  return null;
}

function trimSampleText(value: string): string {
  return value.length > 240 ? `${value.slice(0, 237)}...` : value;
}

function compareTextByPosition(
  leftLines: string[],
  rightLines: string[],
  truncated: boolean,
): TextLineComparison {
  const max = Math.max(leftLines.length, rightLines.length);
  let unchangedLines = 0;
  let addedLines = 0;
  let removedLines = 0;
  let changedLines = 0;
  const sample: TextDiffOperation[] = [];

  for (let index = 0; index < max; index += 1) {
    const left = leftLines[index];
    const right = rightLines[index];
    if (left === right) {
      unchangedLines += 1;
      continue;
    }
    if (left === undefined) {
      addedLines += 1;
      if (sample.length < MAX_TEXT_DIFF_SAMPLE) {
        sample.push({ type: 'added', lineNumber: index + 1, text: trimSampleText(right ?? '') });
      }
      continue;
    }
    if (right === undefined) {
      removedLines += 1;
      if (sample.length < MAX_TEXT_DIFF_SAMPLE) {
        sample.push({ type: 'removed', lineNumber: index + 1, text: trimSampleText(left) });
      }
      continue;
    }
    changedLines += 1;
    if (sample.length < MAX_TEXT_DIFF_SAMPLE) {
      sample.push({ type: 'removed', lineNumber: index + 1, text: trimSampleText(left) });
    }
    if (sample.length < MAX_TEXT_DIFF_SAMPLE) {
      sample.push({ type: 'added', lineNumber: index + 1, text: trimSampleText(right) });
    }
  }

  return {
    algorithm: 'position',
    leftLineCount: leftLines.length,
    rightLineCount: rightLines.length,
    unchangedLines,
    addedLines,
    removedLines,
    changedLines,
    sample,
    truncated,
  };
}

export function compareTextLines(
  leftText: string,
  rightText: string,
  truncated = false,
): TextLineComparison {
  const leftLines = splitLines(leftText);
  const rightLines = splitLines(rightText);

  if (leftLines.length * rightLines.length > MAX_LCS_CELLS) {
    return compareTextByPosition(leftLines, rightLines, truncated);
  }

  const columns = rightLines.length + 1;
  const table = new Uint16Array((leftLines.length + 1) * columns);
  for (let leftIndex = leftLines.length - 1; leftIndex >= 0; leftIndex -= 1) {
    for (let rightIndex = rightLines.length - 1; rightIndex >= 0; rightIndex -= 1) {
      const current = leftIndex * columns + rightIndex;
      if (leftLines[leftIndex] === rightLines[rightIndex]) {
        table[current] = table[(leftIndex + 1) * columns + rightIndex + 1] + 1;
      } else {
        table[current] = Math.max(
          table[(leftIndex + 1) * columns + rightIndex],
          table[leftIndex * columns + rightIndex + 1],
        );
      }
    }
  }

  let leftIndex = 0;
  let rightIndex = 0;
  let unchangedLines = 0;
  let addedLines = 0;
  let removedLines = 0;
  const sample: TextDiffOperation[] = [];

  while (leftIndex < leftLines.length && rightIndex < rightLines.length) {
    if (leftLines[leftIndex] === rightLines[rightIndex]) {
      unchangedLines += 1;
      leftIndex += 1;
      rightIndex += 1;
      continue;
    }

    if (
      table[(leftIndex + 1) * columns + rightIndex] >= table[leftIndex * columns + rightIndex + 1]
    ) {
      removedLines += 1;
      if (sample.length < MAX_TEXT_DIFF_SAMPLE) {
        sample.push({
          type: 'removed',
          lineNumber: leftIndex + 1,
          text: trimSampleText(leftLines[leftIndex]),
        });
      }
      leftIndex += 1;
    } else {
      addedLines += 1;
      if (sample.length < MAX_TEXT_DIFF_SAMPLE) {
        sample.push({
          type: 'added',
          lineNumber: rightIndex + 1,
          text: trimSampleText(rightLines[rightIndex]),
        });
      }
      rightIndex += 1;
    }
  }

  while (leftIndex < leftLines.length) {
    removedLines += 1;
    if (sample.length < MAX_TEXT_DIFF_SAMPLE) {
      sample.push({
        type: 'removed',
        lineNumber: leftIndex + 1,
        text: trimSampleText(leftLines[leftIndex]),
      });
    }
    leftIndex += 1;
  }

  while (rightIndex < rightLines.length) {
    addedLines += 1;
    if (sample.length < MAX_TEXT_DIFF_SAMPLE) {
      sample.push({
        type: 'added',
        lineNumber: rightIndex + 1,
        text: trimSampleText(rightLines[rightIndex]),
      });
    }
    rightIndex += 1;
  }

  return {
    algorithm: 'lcs',
    leftLineCount: leftLines.length,
    rightLineCount: rightLines.length,
    unchangedLines,
    addedLines,
    removedLines,
    changedLines: Math.min(addedLines, removedLines),
    sample,
    truncated,
  };
}

export function parseArchiveManifest(buffer: Buffer): ArchiveManifestParseResult {
  const entries: ArchiveEntrySummary[] = [];
  let offset = 0;
  let readable = false;
  let truncated = false;

  while (offset + 30 <= buffer.byteLength && entries.length < MAX_ARCHIVE_ENTRIES) {
    if (buffer.readUInt32LE(offset) !== 0x04034b50) {
      break;
    }
    readable = true;
    const flags = buffer.readUInt16LE(offset + 6);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const uncompressedSize = buffer.readUInt32LE(offset + 22);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > buffer.byteLength) {
      truncated = true;
      break;
    }

    const name = buffer.subarray(nameStart, nameEnd).toString('utf8');
    if (name && !name.endsWith('/')) {
      entries.push({ name, compressedSize, uncompressedSize });
    }

    if ((flags & 0x08) !== 0 || compressedSize === 0xffffffff) {
      truncated = true;
      break;
    }

    const nextOffset = nameEnd + extraLength + compressedSize;
    if (nextOffset <= offset || nextOffset > buffer.byteLength) {
      truncated = nextOffset > buffer.byteLength;
      break;
    }
    offset = nextOffset;
  }

  if (entries.length >= MAX_ARCHIVE_ENTRIES) {
    truncated = true;
  }

  return { entries, readable, truncated };
}

export function compareArchiveManifests(
  left: ArchiveManifestParseResult,
  right: ArchiveManifestParseResult,
): ArchiveManifestComparison {
  const leftMap = new Map(left.entries.map((entry) => [entry.name, entry]));
  const rightMap = new Map(right.entries.map((entry) => [entry.name, entry]));
  const addedEntries: ArchiveEntrySummary[] = [];
  const removedEntries: ArchiveEntrySummary[] = [];
  const changedEntries: ArchiveManifestComparison['changedEntries'] = [];
  let commonEntryCount = 0;

  for (const [name, rightEntry] of rightMap) {
    const leftEntry = leftMap.get(name);
    if (!leftEntry) {
      addedEntries.push(rightEntry);
      continue;
    }
    commonEntryCount += 1;
    if (
      leftEntry.compressedSize !== rightEntry.compressedSize ||
      leftEntry.uncompressedSize !== rightEntry.uncompressedSize
    ) {
      changedEntries.push({ name, left: leftEntry, right: rightEntry });
    }
  }

  for (const [name, leftEntry] of leftMap) {
    if (!rightMap.has(name)) {
      removedEntries.push(leftEntry);
    }
  }

  return {
    leftEntryCount: left.entries.length,
    rightEntryCount: right.entries.length,
    addedEntries: addedEntries.slice(0, 100),
    removedEntries: removedEntries.slice(0, 100),
    changedEntries: changedEntries.slice(0, 100),
    commonEntryCount,
    truncated:
      left.truncated ||
      right.truncated ||
      addedEntries.length > 100 ||
      removedEntries.length > 100 ||
      changedEntries.length > 100,
  };
}
