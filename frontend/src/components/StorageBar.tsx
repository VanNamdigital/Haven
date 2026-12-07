import type { Workspace } from '../lib/types';
import { useI18n } from '../lib/i18n';

function formatBytes(value: string | number): string {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let i = 0;
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i++;
  }
  return `${size.toFixed(1)} ${units[i]}`;
}

type StorageBarProps = { workspace: Workspace | null };

export function StorageBar({ workspace }: StorageBarProps): JSX.Element {
  const { locale, t } = useI18n();

  if (!workspace) return <></>;

  const used = Number(workspace.accountStorageUsedBytes ?? workspace.account_storage_used_bytes ?? workspace.storageUsedBytes);
  const quota = Number(workspace.accountStorageQuotaBytes ?? workspace.account_storage_quota_bytes ?? workspace.storageQuotaBytes);
  const pct = quota > 0 ? Math.min(100, (used / quota) * 100) : 0;
  const color = pct >= 95 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-sky-700';

  return (
    <div className="px-4 py-3 border-t border-slate-100">
      <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
        <span>{t(locale, 'storage.accountStorage')}</span>
        <span>
          {formatBytes(used)} / {formatBytes(quota)}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${color}`}
          style={{ width: `${pct.toFixed(1)}%` }}
        />
      </div>
      <p className="mt-2 text-[11px] leading-4 text-slate-500">
        {t(locale, 'storage.sharedPoolNote')}
      </p>
    </div>
  );
}
