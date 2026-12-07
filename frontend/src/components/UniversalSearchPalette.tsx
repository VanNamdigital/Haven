import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';

type SearchHit = {
  fileId: string;
  fileName: string;
  workspaceId: string;
  score: number;
  metadata?: Record<string, unknown>;
};

export function UniversalSearchPalette({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect?: (hit: SearchHit) => void;
}): JSX.Element | null {
  const { locale } = useI18n();
  const searchLabel = { 'vi-VN': 'Tìm file, metadata', en: 'Search files and metadata', ru: 'Поиск файлов и метаданных', 'zh-CN': '搜索文件和元数据' }[locale];
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [facets, setFacets] = useState<Record<string, Array<{ value: string; count: number }>>>({});
  const [loading, setLoading] = useState(false);
  const [activeFacet, setActiveFacet] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params: Record<string, string> = { q: query, size: '20' };
        for (const [key, value] of Object.entries(activeFacet)) {
          params[`facets[${key}]`] = value;
        }
        const res = await api.get('/search', { params });
        const payload = res.data?.data ?? res.data;
        setHits(payload?.hits ?? []);
        setFacets(payload?.facets ?? {});
      } catch {
        setHits([]);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [open, query, activeFacet]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-950/40 p-4 pt-[10vh]">
      <div className="w-full max-w-2xl overflow-hidden rounded-lg bg-white shadow-2xl" data-testid="universal-search">
        <div className="border-b border-slate-100 px-4 py-3">
          <input
            autoFocus
            data-testid="search-input"
            aria-label={searchLabel}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm file, metadata… (⌘K)"
            className="w-full border-0 text-base outline-none"
          />
        </div>
        <div className="max-h-[50vh] overflow-auto">
          {loading && <p className="px-4 py-3 text-sm text-slate-500">Đang tìm…</p>}
          {!loading && hits.length === 0 && (
            <p className="px-4 py-3 text-sm text-slate-500">Không có kết quả.</p>
          )}
          {hits.map((hit) => (
            <button
              key={hit.fileId}
              type="button"
              data-testid="search-hit"
              className="flex w-full items-start justify-between gap-3 border-b border-slate-50 px-4 py-3 text-left hover:bg-slate-50"
              onClick={() => {
                onSelect?.(hit);
                onClose();
              }}
            >
              <div>
                <p className="text-sm font-medium text-slate-800">{hit.fileName}</p>
                <p className="text-xs text-slate-500">{hit.workspaceId.slice(0, 8)}</p>
              </div>
              <div className="flex flex-wrap justify-end gap-1">
                {Object.entries(hit.metadata ?? {})
                  .slice(0, 3)
                  .map(([k, v]) => (
                    <span
                      key={k}
                      className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600"
                    >
                      {k}: {String(v)}
                    </span>
                  ))}
              </div>
            </button>
          ))}
        </div>
        {Object.keys(facets).length > 0 && (
          <div className="border-t border-slate-100 px-4 py-3">
            <p className="text-xs font-semibold uppercase text-slate-500">Facets</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {Object.entries(facets).map(([key, buckets]) =>
                buckets.slice(0, 4).map((bucket) => (
                  <button
                    key={`${key}:${bucket.value}`}
                    type="button"
                    data-testid={`facet-${key}`}
                    className={`rounded-full border px-2 py-0.5 text-xs ${
                      activeFacet[key] === bucket.value
                        ? 'border-sky-600 bg-sky-50 text-sky-800'
                        : 'border-slate-200 text-slate-600'
                    }`}
                    onClick={() =>
                      setActiveFacet((prev) => ({
                        ...prev,
                        [key]: prev[key] === bucket.value ? '' : bucket.value,
                      }))
                    }
                  >
                    {key}: {bucket.value} ({bucket.count})
                  </button>
                )),
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
