type IconProps = { className?: string; size?: number };

const icon =
  (path: string, viewBox = '0 0 24 24') =>
  ({ className = '', size = 18 }: IconProps) =>
    (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox={viewBox}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d={path} />
      </svg>
    );

const iconMulti =
  (paths: string[], viewBox = '0 0 24 24') =>
  ({ className = '', size = 18 }: IconProps) =>
    (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox={viewBox}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        {paths.map((p, i) => (
          <path key={i} d={p} />
        ))}
      </svg>
    );

export const HomeIcon = icon('M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V9.5z');
export const FolderIcon = icon(
  'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z',
);
export const StarIcon = icon(
  'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
);
export const ClockIcon = iconMulti(['M12 2a10 10 0 100 20A10 10 0 0012 2z', 'M12 6v6l4 2']);
export const ShareIcon = icon(
  'M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8M16 6l-4-4-4 4M12 2v13',
);
export const TrashIcon = iconMulti([
  'M3 6h18',
  'M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6',
  'M10 11v6M14 11v6',
  'M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2',
]);
export const SearchIcon = iconMulti(['M11 19a8 8 0 100-16 8 8 0 000 16z', 'M21 21l-4.35-4.35']);
export const BellIcon = iconMulti([
  'M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9',
  'M13.73 21a2 2 0 01-3.46 0',
]);
export const ChevronLeftIcon = icon('M15 18l-6-6 6-6');
export const ChevronRightIcon = icon('M9 18l6-6-6-6');
export const ChevronDownIcon = icon('M6 9l6 6 6-6');
export const UploadIcon = iconMulti(['M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4', 'M17 8l-5-5-5 5', 'M12 3v12']);
export const DownloadIcon = iconMulti([
  'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4',
  'M7 10l5 5 5-5',
  'M12 15V3',
]);
export const GridIcon = iconMulti([
  'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
]);
export const ListIcon = iconMulti(['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01']);
export const MenuIcon = iconMulti(['M4 6h16', 'M4 12h16', 'M4 18h16']);
export const MoreVertIcon = icon('M12 5h.01M12 12h.01M12 19h.01', '0 0 24 24');
export const FileIcon = iconMulti([
  'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z',
  'M14 2v6h6',
]);
export const FileTextIcon = iconMulti([
  'M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z',
  'M14 2v6h6',
  'M16 13H8',
  'M16 17H8',
  'M10 9H8',
]);
export const ImageIcon = iconMulti([
  'M21 19a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h14a2 2 0 012 2v14z',
  'M8.5 10a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  'M21 15l-5-5L5 21',
]);
export const VideoIcon = iconMulti([
  'M23 7l-7 5 7 5V7z',
  'M1 5a2 2 0 012-2h12a2 2 0 012 2v14a2 2 0 01-2 2H3a2 2 0 01-2-2V5z',
]);
export const ArchiveIcon = iconMulti([
  'M21 8v13H3V8',
  'M1 3h22v5H1z',
  'M10 12h4',
]);
export const CogIcon = iconMulti([
  'M12 15a3 3 0 100-6 3 3 0 000 6z',
  'M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z',
]);
export const LogOutIcon = iconMulti([
  'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4',
  'M16 17l5-5-5-5',
  'M21 12H9',
]);
export const PlusIcon = icon('M12 5v14M5 12h14');
export const XIcon = icon('M18 6L6 18M6 6l12 12');
export const CheckIcon = icon('M20 6L9 17l-5-5');
export const MessageIcon = iconMulti([
  'M21 15a4 4 0 01-4 4H8l-5 3V7a4 4 0 014-4h10a4 4 0 014 4v8z',
  'M8 9h8',
  'M8 13h5',
]);
export const PaperclipIcon = iconMulti([
  'M21.44 11.05l-8.49 8.49a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.19 9.19a2 2 0 01-2.83-2.83l8.49-8.49',
]);
export const RefreshIcon = iconMulti([
  'M23 4v6h-6',
  'M1 20v-6h6',
  'M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15',
]);
export const LockIcon = iconMulti([
  'M19 11H5a2 2 0 00-2 2v7a2 2 0 002 2h14a2 2 0 002-2v-7a2 2 0 00-2-2z',
  'M7 11V7a5 5 0 0110 0v4',
]);
export const EyeIcon = iconMulti([
  'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z',
  'M12 15a3 3 0 100-6 3 3 0 000 6z',
]);
export const EyeOffIcon = iconMulti([
  'M3 3l18 18',
  'M10.6 10.6A2 2 0 0012 14a2 2 0 001.4-.6',
  'M9.9 5.2A10.5 10.5 0 0112 5c6.5 0 10 7 10 7a18 18 0 01-3.1 4.2',
  'M6.6 6.6C3.6 8.4 2 12 2 12s3.5 7 10 7a10.7 10.7 0 004.2-.8',
]);
export const TargetIcon = iconMulti([
  'M12 2v3M12 19v3M2 12h3M19 12h3',
  'M12 8a4 4 0 100 8 4 4 0 000-8z',
  'M12 5a7 7 0 100 14 7 7 0 000-14z',
]);
export const WorkspaceIcon = iconMulti([
  'M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z',
  'M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z',
]);
export const TagIcon = iconMulti([
  'M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z',
  'M7 7h.01',
]);
export const ActivityIcon = icon('M22 12h-4l-3 9L9 3l-3 9H2');
export const UsersIcon = iconMulti([
  'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2',
  'M9 11a4 4 0 100-8 4 4 0 000 8z',
  'M23 21v-2a4 4 0 00-3-3.87',
  'M16 3.13a4 4 0 010 7.75',
]);
export const ShieldIcon = iconMulti([
  'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  'M9.5 12l1.7 1.7 3.8-4.2',
]);
export const AlertTriangleIcon = iconMulti([
  'M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z',
  'M12 9v4',
  'M12 17h.01',
]);
export const InboxIcon = iconMulti([
  'M22 12h-6l-2 3h-4l-2-3H2',
  'M5.45 5.11L2 12v6a2 2 0 002 2h16a2 2 0 002-2v-6l-3.45-6.89A2 2 0 0016.76 4H7.24a2 2 0 00-1.79 1.11z',
]);
export const DatabaseIcon = iconMulti([
  'M12 2C8.13 2 5 4.69 5 8c0 3.31 3.13 6 7 6s7-2.69 7-6c0-3.31-3.13-6-7-6z',
  'M5 8v4c0 3.31 3.13 6 7 6s7-2.69 7-6V8',
  'M5 12v4c0 3.31 3.13 6 7 6s7-2.69 7-6v-4',
]);
export const LinkIcon = iconMulti([
  'M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71',
  'M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71',
]);

export const MaximizeIcon = iconMulti([
  'M8 3H5a2 2 0 00-2 2v3',
  'M21 8V5a2 2 0 00-2-2h-3',
  'M3 16v3a2 2 0 002 2h3',
  'M16 21h3a2 2 0 002-2v-3',
]);

export const MinimizeIcon = iconMulti([
  'M8 3v3a2 2 0 01-2 2H3',
  'M21 8h-3a2 2 0 01-2-2V3',
  'M3 16h3a2 2 0 012 2v3',
  'M16 21v-3a2 2 0 012-2h3',
]);
