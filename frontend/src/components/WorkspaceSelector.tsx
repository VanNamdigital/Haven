import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { WorkspaceIcon, ChevronDownIcon, CheckIcon } from './icons';
import type { Workspace } from '../lib/types';

type WorkspaceSelectorProps = {
  workspaces: Workspace[];
  currentId: string | null;
  onChange: (id: string) => void;
};

export function WorkspaceSelector({ workspaces, currentId, onChange }: WorkspaceSelectorProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const current = workspaces.find((w) => w.id === currentId);

  useEffect(() => {
    const handleDocumentMouseDown = (event: MouseEvent) => {
      if (!open) {
        return;
      }

      const target = event.target as Node;
      if (containerRef.current && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleDocumentMouseDown);
    return () => document.removeEventListener('mousedown', handleDocumentMouseDown);
  }, [open]);

  const TYPE_COLORS: Record<string, string> = {
    project: 'bg-sky-50 text-sky-800 ring-1 ring-sky-100',
    department: 'bg-violet-50 text-violet-800 ring-1 ring-violet-100',
    team: 'bg-emerald-100 text-emerald-700',
    personal: 'bg-amber-100 text-amber-700',
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="dms-focus flex w-full items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm transition-colors hover:bg-slate-50"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <WorkspaceIcon size={15} className="shrink-0 text-sky-700" />
        <span className="flex-1 truncate text-left font-medium text-slate-800">
          {current?.name ?? 'Select workspace'}
        </span>
        {current && (
          <span className={clsx('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase', TYPE_COLORS[current.type] ?? 'bg-slate-100 text-slate-600')}>
            {current.type}
          </span>
        )}
        <ChevronDownIcon size={14} className={clsx('shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <ul
          role="listbox"
          className="dms-menu absolute left-0 top-full z-30 mt-1 w-full min-w-[220px] py-1"
        >
          {workspaces.map((ws) => (
            <li key={ws.id} role="option" aria-selected={ws.id === currentId}>
              <button
                type="button"
                onClick={() => { onChange(ws.id); setOpen(false); }}
                className={clsx(
                  'dms-focus flex w-full items-center gap-2.5 px-3 py-2.5 text-sm transition-colors hover:bg-slate-50',
                  ws.id === currentId ? 'text-sky-800' : 'text-slate-700',
                )}
              >
                <WorkspaceIcon size={14} className={ws.id === currentId ? 'text-sky-700' : 'text-slate-400'} />
                <span className="flex-1 truncate font-medium">{ws.name}</span>
                <span className={clsx('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase', TYPE_COLORS[ws.type] ?? 'bg-slate-100 text-slate-600')}>
                  {ws.type}
                </span>
                {ws.id === currentId && <CheckIcon size={13} className="shrink-0 text-sky-700" />}
              </button>
            </li>
          ))}
          {workspaces.length === 0 && (
            <li className="px-3 py-3 text-sm text-slate-400">No workspaces available</li>
          )}
        </ul>
      )}
    </div>
  );
}
