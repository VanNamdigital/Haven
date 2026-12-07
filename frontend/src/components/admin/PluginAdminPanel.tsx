import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';

type Candidate = { id: string; pluginId: string; version: string; sha256: string; status: string; createdAt: string; review: string | null; validation: { fileCount: number; unpackedBytes: number } };
type Catalog = { id: string; name: string; version: string };
type Build = { id: string; candidate_id: string; revision: string; status: string; error: string | null; evidence: { sha256: string } | null };
const labels = {
  'vi-VN': { title: 'Quản lý plugin', upload: 'Tải lên và kiểm tra .tgz', installed: 'Đang cài đặt', candidate: 'Ứng viên release', review: 'Ghi chú kiểm tra publisher và hash', approve: 'Duyệt package', reject: 'Từ chối', download: 'Tải package đã duyệt', refresh: 'Làm mới', help: 'Package được kiểm tra integrity/compatibility và lưu làm ứng viên. Sau khi duyệt, tải package để build và phát hành qua pipeline riêng.', busy: 'Đang kiểm tra…' },
  en: { title: 'Plugin administration', upload: 'Upload and validate .tgz', installed: 'Installed catalog', candidate: 'Release candidates', review: 'Publisher and hash review note', approve: 'Approve package', reject: 'Reject', download: 'Download approved package', refresh: 'Refresh', help: 'Packages are validated for integrity/compatibility and stored as candidates. Download approved packages for a separate build and release pipeline.', busy: 'Validating…' },
  ru: { title: 'Управление плагинами', upload: 'Загрузить и проверить .tgz', installed: 'Установленные плагины', candidate: 'Кандидаты выпуска', review: 'Проверка издателя и хеша', approve: 'Одобрить пакет', reject: 'Отклонить', download: 'Скачать одобренный пакет', refresh: 'Обновить', help: 'Пакеты проверяются и сохраняются как кандидаты. Одобренные пакеты собираются и выпускаются отдельным процессом.', busy: 'Проверка…' },
  'zh-CN': { title: '插件管理', upload: '上传并验证 .tgz', installed: '已安装目录', candidate: '发布候选', review: '发布者和哈希审查说明', approve: '批准软件包', reject: '拒绝', download: '下载已批准的软件包', refresh: '刷新', help: '软件包经过完整性和兼容性验证后保存为候选。批准的软件包使用独立的构建和发布流程。', busy: '验证中…' },
};

export function PluginAdminPanel(): JSX.Element {
  const { locale } = useI18n(); const l = labels[locale];
  const [catalog, setCatalog] = useState<Catalog[]>([]); const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [revision, setRevision] = useState(''); const [builds, setBuilds] = useState<Build[]>([]);
  const reload = useCallback(async () => {
    const [releases, pending] = await Promise.all([api.get('/admin/plugin-releases'), api.get('/admin/plugin-builds')]); setCatalog(releases.data.catalog); setCandidates(releases.data.candidates); setBuilds(pending.data);
  }, []);
  useEffect(() => { reload().catch(err => setError(String(err.message))); }, [reload]);
  async function act(action: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await action(); await reload(); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }
  async function download(candidate: Candidate) {
    const { data } = await api.get(`/admin/plugin-releases/${candidate.id}/package`, { responseType: 'blob' });
    const url = URL.createObjectURL(data); const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `${candidate.pluginId}-${candidate.version}.tgz`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="space-y-4 p-4">
    <h2 className="text-lg font-semibold">{l.title}</h2><p className="text-sm text-slate-600">{l.help}</p>
    {error && <p role="alert" className="rounded bg-red-50 p-3 text-red-700">{error}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <input aria-label={l.upload} type="file" accept=".tgz" disabled={busy} onChange={event => setFile(event.target.files?.[0] ?? null)} />
      <button className="dms-button-primary" disabled={busy || !file} onClick={() => act(async () => { const data = new FormData(); if (file) data.append('package', file); await api.post('/admin/plugin-releases', data); })}>{busy ? l.busy : l.upload}</button>
      <button className="dms-button-secondary" disabled={busy} onClick={() => act(reload)}>{l.refresh}</button>
    </div>
    <h3 className="font-semibold">{l.installed}</h3><ul>{catalog.map(item => <li key={item.id}>{item.name} · {item.version}</li>)}</ul>
    <h3 className="font-semibold">{l.candidate}</h3>
    {candidates.map(candidate => <article key={candidate.id} className="space-y-2 rounded border p-3">
      <p className="font-medium">{candidate.pluginId} · {candidate.version} · {candidate.status}</p>
      <p className="break-all font-mono text-xs">SHA-256: {candidate.sha256}</p>
      <p className="text-xs text-slate-500">{candidate.validation.fileCount} files · {candidate.validation.unpackedBytes.toLocaleString()} bytes · {new Date(candidate.createdAt).toLocaleString()}</p>
      {candidate.review && <p className="text-sm">{candidate.review}</p>}
      {candidate.status === 'VALIDATED' && <div className="flex flex-wrap gap-2">
        <input className="dms-input min-w-0 flex-1" aria-label={l.review} placeholder={l.review} value={notes[candidate.id] ?? ''} maxLength={2000} onChange={event => setNotes(prev => ({ ...prev, [candidate.id]: event.target.value }))} />
        {[true, false].map(approved => <button key={String(approved)} className="dms-button-secondary" disabled={busy || !notes[candidate.id]?.trim()} onClick={() => act(() => api.post(`/admin/plugin-releases/${candidate.id}/review`, { approved, note: notes[candidate.id] }))}>{approved ? l.approve : l.reject}</button>)}
      </div>}
      {candidate.status === 'APPROVED' && <div className="flex flex-wrap gap-2"><button className="dms-button-secondary" disabled={busy} onClick={() => act(() => download(candidate))}>{l.download}</button><button className="dms-button-secondary" disabled={busy || !/^[a-f0-9]{40}$/.test(revision)} onClick={() => act(() => api.post(`/admin/plugin-builds/candidates/${candidate.id}`, { revision }))}>{locale === 'vi-VN' ? 'Yêu cầu build cách ly' : locale === 'ru' ? 'Изолированная сборка' : locale === 'zh-CN' ? '请求隔离构建' : 'Request isolated build'}</button></div>}
    </article>)}
    <section className="space-y-2 rounded border p-3">
      <label className="block text-sm">Git revision<input className="dms-input mt-1 w-full font-mono" value={revision} maxLength={40} onChange={event => setRevision(event.target.value.trim())} placeholder="40-character commit SHA" /></label>
      <h3 className="font-semibold">{locale === 'vi-VN' ? 'Trạng thái build release' : 'Release builds'}</h3>
      {builds.map(build => <article key={build.id} className="rounded border p-2 text-xs"><p>{build.status} · {build.revision}</p>{build.error && <p className="text-red-700">{build.error}</p>}{build.evidence && <p className="break-all font-mono">SHA-256: {build.evidence.sha256}</p>}{build.status === 'BUILT' && <button disabled={busy} className="dms-button-secondary" onClick={() => act(async () => { const { data } = await api.get(`/admin/plugin-builds/${build.id}/artifact`, { responseType: 'blob' }); const url = URL.createObjectURL(data); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `haven-build-${build.id}.tgz`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); })}>{locale === 'vi-VN' ? 'Tải artifact release' : 'Download release artifact'}</button>}</article>)}
    </section>
  </section>;
}
