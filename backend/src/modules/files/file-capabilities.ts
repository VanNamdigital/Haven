export type PreviewKind =
  | 'pdf'
  | 'office'
  | 'image'
  | 'video'
  | 'audio'
  | 'cad'
  | 'model'
  | 'archive'
  | 'text'
  | 'unsupported';

type ConversionStatus =
  | 'not_required'
  | 'queued'
  | 'converting'
  | 'ready'
  | 'failed'
  | 'unsupported';

export type FileCapabilityResult = {
  extension: string;
  effectiveMimeType: string;
  uploadAllowed: boolean;
  uploadDeniedReason?: string;
  previewSupported: boolean;
  previewKind: PreviewKind;
  previewUnsupportedReason?: string;
  conversionSupported: boolean;
  conversionStatus: ConversionStatus;
  conversionEngine?: 'dwg-dxf' | 'ifc-xkt' | 'assimp' | 'freecad-occt';
  conversionUnsupportedReason?: string;
};

const unknownMimeTypes = new Set(['', 'application/octet-stream', 'binary/octet-stream']);

const globallyDeniedExtensions = new Set([
  'exe',
  'bat',
  'cmd',
  'ps1',
  'vbs',
  'scr',
  'msi',
  'com',
]);

const executableMimeTypes = new Set([
  'application/x-msdownload',
  'application/x-msdos-program',
  'application/x-ms-installer',
  'application/vnd.microsoft.portable-executable',
]);

const zipContainerExtensions = new Set(['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'ifczip']);

const pdfExtensions = new Set(['pdf']);
const imageExtensions = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'tif', 'tiff']);
const videoExtensions = new Set(['mp4', 'webm', 'mov', 'avi', 'mkv']);
const audioExtensions = new Set(['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg']);
const officeExtensions = new Set([
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'odt',
  'ods',
  'odp',
  'rtf',
  'csv',
]);
const textExtensions = new Set(['txt', 'md', 'json', 'xml', 'yaml', 'yml', 'ts', 'tsx', 'js', 'jsx', 'css', 'html', 'log']);
const archivePreviewExtensions = new Set(['zip', 'jar', 'war', 'ear']);
const archiveStorageExtensions = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'jar', 'war', 'ear']);
const directCadPreviewExtensions = new Set(['dxf']);
const convertibleCadPreviewExtensions = new Set(['dwg']);
const directModelPreviewExtensions = new Set(['xkt']);
const convertibleModelPreviewExtensions = new Set(['ifc']);

export const technicalModelExtensions = new Set([
  'dwg',
  'dxf',
  'rvt',
  'ifc',
  'ifczip',
  'step',
  'stp',
  'iges',
  'igs',
  'obj',
  'fbx',
  'gltf',
  'glb',
  'dae',
  '3ds',
  'skp',
  'stl',
  'ply',
  'las',
  'laz',
  'e57',
  'pts',
  'xyz',
  'xkt',
]);

const assimpCandidateExtensions = new Set(['obj', 'stl', 'ply', 'dae', '3ds']);
const freeCadCandidateExtensions = new Set(['step', 'stp', 'iges', 'igs']);

export function normalizeExtensionFromName(fileName: string): string {
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot < 0 || lastDot === fileName.length - 1) {
    return '';
  }
  return fileName.slice(lastDot + 1).toLowerCase();
}

export function normalizeMimeType(mimeType?: string | null): string {
  return (mimeType ?? '').split(';')[0].trim().toLowerCase();
}

export function isUnknownMimeType(mimeType?: string | null): boolean {
  return unknownMimeTypes.has(normalizeMimeType(mimeType));
}

export function isGloballyDeniedExtension(extension: string): boolean {
  return globallyDeniedExtensions.has(extension.toLowerCase());
}

function isExecutableDetectedMime(mimeType?: string | null): boolean {
  return executableMimeTypes.has(normalizeMimeType(mimeType));
}

export function isDeclaredMimeCompatible(fileName: string, declaredMimeType: string, detectedMimeType?: string): boolean {
  const declared = normalizeMimeType(declaredMimeType);
  const detected = normalizeMimeType(detectedMimeType);
  if (!detected || declared === detected || isUnknownMimeType(declared)) {
    return true;
  }

  const extension = normalizeExtensionFromName(fileName);
  if (detected === 'application/zip' && zipContainerExtensions.has(extension)) {
    return true;
  }

  if (technicalModelExtensions.has(extension) && (detected === 'model/gltf-binary' || isUnknownMimeType(detected))) {
    return true;
  }

  if (isExecutableDetectedMime(detected)) {
    return false;
  }

  return false;
}

function isZipContainerExtension(extension: string): boolean {
  return zipContainerExtensions.has(extension.toLowerCase());
}

export function resolveFileCapabilities(input: {
  fileName: string;
  mimeType?: string | null;
  detectedMimeType?: string | null;
}): FileCapabilityResult {
  const extension = normalizeExtensionFromName(input.fileName);
  const declaredMimeType = normalizeMimeType(input.mimeType);
  const detectedMimeType = normalizeMimeType(input.detectedMimeType);
  const effectiveMimeType =
    detectedMimeType && !isUnknownMimeType(detectedMimeType) && !isZipContainerExtension(extension)
      ? detectedMimeType
      : declaredMimeType || detectedMimeType || 'application/octet-stream';

  if (isGloballyDeniedExtension(extension) || isExecutableDetectedMime(detectedMimeType)) {
    return {
      extension,
      effectiveMimeType,
      uploadAllowed: false,
      uploadDeniedReason: 'blocked_by_security_policy',
      previewSupported: false,
      previewKind: 'unsupported',
      previewUnsupportedReason: 'File type is blocked by security policy.',
      conversionSupported: false,
      conversionStatus: 'unsupported',
      conversionUnsupportedReason: 'Blocked by security policy.',
    };
  }

  const base = {
    extension,
    effectiveMimeType,
    uploadAllowed: true,
  };

  if (effectiveMimeType === 'application/pdf' || pdfExtensions.has(extension)) {
    return { ...base, previewSupported: true, previewKind: 'pdf', conversionSupported: false, conversionStatus: 'not_required' };
  }
  if (directCadPreviewExtensions.has(extension)) {
    return {
      ...base,
      previewSupported: true,
      previewKind: 'cad',
      conversionSupported: false,
      conversionStatus: 'not_required',
    };
  }
  if (convertibleCadPreviewExtensions.has(extension)) {
    return {
      ...base,
      previewSupported: true,
      previewKind: 'cad',
      conversionSupported: true,
      conversionStatus: 'ready',
      conversionEngine: 'dwg-dxf',
    };
  }
  if (directModelPreviewExtensions.has(extension)) {
    return { ...base, previewSupported: true, previewKind: 'model', conversionSupported: false, conversionStatus: 'not_required' };
  }
  if (convertibleModelPreviewExtensions.has(extension)) {
    return {
      ...base,
      previewSupported: true,
      previewKind: 'model',
      conversionSupported: true,
      conversionStatus: 'queued',
      conversionEngine: 'ifc-xkt',
    };
  }
  if (assimpCandidateExtensions.has(extension)) {
    return {
      ...base,
      previewSupported: false,
      previewKind: 'unsupported',
      previewUnsupportedReason: '3D preview requires an Assimp conversion worker that is not enabled in this deployment.',
      conversionSupported: false,
      conversionStatus: 'unsupported',
      conversionEngine: 'assimp',
      conversionUnsupportedReason: 'Assimp converter is not configured.',
    };
  }
  if (freeCadCandidateExtensions.has(extension)) {
    return {
      ...base,
      previewSupported: false,
      previewKind: 'unsupported',
      previewUnsupportedReason: 'STEP/IGES preview requires a FreeCAD/OCCT conversion worker that is not enabled in this deployment.',
      conversionSupported: false,
      conversionStatus: 'unsupported',
      conversionEngine: 'freecad-occt',
      conversionUnsupportedReason: 'FreeCAD/OCCT converter is not configured.',
    };
  }
  if (technicalModelExtensions.has(extension)) {
    return {
      ...base,
      previewSupported: false,
      previewKind: 'unsupported',
      previewUnsupportedReason: 'This CAD/BIM/3D format can be stored and downloaded, but preview is not supported yet.',
      conversionSupported: false,
      conversionStatus: 'unsupported',
      conversionUnsupportedReason: 'No stable OSS converter is configured for this format.',
    };
  }
  if (effectiveMimeType.startsWith('image/') || imageExtensions.has(extension)) {
    return { ...base, previewSupported: true, previewKind: 'image', conversionSupported: false, conversionStatus: 'not_required' };
  }
  if (effectiveMimeType.startsWith('video/') || videoExtensions.has(extension)) {
    return { ...base, previewSupported: true, previewKind: 'video', conversionSupported: false, conversionStatus: 'not_required' };
  }
  if (effectiveMimeType.startsWith('audio/') || audioExtensions.has(extension)) {
    return { ...base, previewSupported: true, previewKind: 'audio', conversionSupported: false, conversionStatus: 'not_required' };
  }
  if (officeExtensions.has(extension)) {
    return { ...base, previewSupported: true, previewKind: 'office', conversionSupported: false, conversionStatus: 'not_required' };
  }
  if (textExtensions.has(extension) || effectiveMimeType.startsWith('text/')) {
    return { ...base, previewSupported: true, previewKind: 'text', conversionSupported: false, conversionStatus: 'not_required' };
  }
  if (archivePreviewExtensions.has(extension)) {
    return { ...base, previewSupported: true, previewKind: 'archive', conversionSupported: false, conversionStatus: 'not_required' };
  }
  if (archiveStorageExtensions.has(extension)) {
    return {
      ...base,
      previewSupported: false,
      previewKind: 'unsupported',
      previewUnsupportedReason: 'Archive storage is supported, but inline preview is only available for ZIP-based archives.',
      conversionSupported: false,
      conversionStatus: 'unsupported',
    };
  }

  return {
    ...base,
    previewSupported: false,
    previewKind: 'unsupported',
    previewUnsupportedReason: 'File này chưa hỗ trợ xem trước.',
    conversionSupported: false,
    conversionStatus: 'unsupported',
    conversionUnsupportedReason: 'No converter is configured for this file type.',
  };
}
