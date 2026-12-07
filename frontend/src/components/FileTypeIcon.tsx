import React from 'react';
import { FileIcon, FileTextIcon, ImageIcon, VideoIcon, ArchiveIcon, FolderIcon } from './icons';

const EXT_MAP: Record<string, { icon: React.FC<{ size?: number; className?: string }>; color: string }> = {
  jpg: { icon: ImageIcon, color: 'text-pink-500' },
  jpeg: { icon: ImageIcon, color: 'text-pink-500' },
  png: { icon: ImageIcon, color: 'text-pink-500' },
  gif: { icon: ImageIcon, color: 'text-pink-500' },
  webp: { icon: ImageIcon, color: 'text-pink-500' },
  svg: { icon: ImageIcon, color: 'text-pink-500' },
  tiff: { icon: ImageIcon, color: 'text-pink-500' },
  bmp: { icon: ImageIcon, color: 'text-pink-500' },
  mp4: { icon: VideoIcon, color: 'text-purple-500' },
  mov: { icon: VideoIcon, color: 'text-purple-500' },
  avi: { icon: VideoIcon, color: 'text-purple-500' },
  mkv: { icon: VideoIcon, color: 'text-purple-500' },
  webm: { icon: VideoIcon, color: 'text-purple-500' },
  zip: { icon: ArchiveIcon, color: 'text-amber-500' },
  rar: { icon: ArchiveIcon, color: 'text-amber-500' },
  '7z': { icon: ArchiveIcon, color: 'text-amber-500' },
  tar: { icon: ArchiveIcon, color: 'text-amber-500' },
  gz: { icon: ArchiveIcon, color: 'text-amber-500' },
  txt: { icon: FileTextIcon, color: 'text-slate-500' },
  md: { icon: FileTextIcon, color: 'text-slate-500' },
  json: { icon: FileTextIcon, color: 'text-green-600' },
  xml: { icon: FileTextIcon, color: 'text-green-600' },
  yaml: { icon: FileTextIcon, color: 'text-green-600' },
  yml: { icon: FileTextIcon, color: 'text-green-600' },
  csv: { icon: FileTextIcon, color: 'text-green-600' },
  pdf: { icon: FileTextIcon, color: 'text-red-500' },
  doc: { icon: FileTextIcon, color: 'text-blue-600' },
  docx: { icon: FileTextIcon, color: 'text-blue-600' },
  xls: { icon: FileTextIcon, color: 'text-emerald-600' },
  xlsx: { icon: FileTextIcon, color: 'text-emerald-600' },
  ppt: { icon: FileTextIcon, color: 'text-orange-500' },
  pptx: { icon: FileTextIcon, color: 'text-orange-500' },
};

type FileTypeIconProps = {
  extension?: string;
  mimeType?: string;
  isFolder?: boolean;
  size?: number;
};

export function FileTypeIcon({ extension, mimeType, isFolder, size = 20 }: FileTypeIconProps): JSX.Element {
  if (isFolder) {
    return <FolderIcon size={size} className="text-blue-400" />;
  }

  const ext = (extension ?? mimeType?.split('/')[1] ?? '').toLowerCase().replace('.', '');
  const match = EXT_MAP[ext];

  if (match) {
    const Icon = match.icon;
    return <Icon size={size} className={match.color} />;
  }

  return <FileIcon size={size} className="text-slate-400" />;
}
