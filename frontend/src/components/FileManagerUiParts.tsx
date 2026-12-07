import React from 'react';
import { clsx } from 'clsx';
import { ChevronDownIcon } from './icons';
import type { SortDir, SortField } from './FileManagerShared';

export function SortTh({
  field,
  active,
  dir,
  onSort,
  children,
  className,
}: {
  field: SortField;
  active: SortField;
  dir: SortDir;
  onSort: (f: SortField) => void;
  children: React.ReactNode;
  className?: string;
}): JSX.Element {
  const isActive = active === field;
  return (
    <th scope="col" className={clsx('py-3 text-left', className)}>
      <button
        type="button"
        onClick={() => onSort(field)}
        className={clsx(
          'dms-focus inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm text-xs font-medium uppercase tracking-wide transition-colors',
          isActive ? 'text-sky-700' : 'text-slate-500 hover:text-slate-700',
        )}
      >
        {children}
        {isActive && (
          <ChevronDownIcon
            size={12}
            className={clsx('shrink-0 transition-transform', dir === 'desc' && 'rotate-180')}
          />
        )}
      </button>
    </th>
  );
}

export function ActionBtn({
  label,
  onClick,
  disabled = false,
  children,
}: {
  label: string;
  onClick: React.MouseEventHandler<HTMLButtonElement>;
  disabled?: boolean;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        'dms-focus flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors',
        disabled
          ? 'cursor-not-allowed opacity-40'
          : 'cursor-pointer hover:bg-slate-200 hover:text-slate-700',
      )}
    >
      {children}
    </button>
  );
}

export function ViewToggle({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={clsx(
        'dms-focus flex h-8 w-8 items-center justify-center text-sm transition-colors',
        active ? 'bg-sky-700 text-white' : 'text-slate-500 hover:bg-slate-100',
      )}
    >
      {children}
    </button>
  );
}

export { EmptyState, NoMatchesState, FileManagerSkeleton } from './file-manager/FileEmptyState';
