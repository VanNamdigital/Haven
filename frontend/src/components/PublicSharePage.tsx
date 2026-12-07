import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes } from '../AppShared';

type PublicShareInfo = {
  fileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: string;
  downloadUrl: string;
};

export function PublicSharePage({ token }: { token: string }): JSX.Element {
  const [info, setInfo] = useState<PublicShareInfo | null>(null);
  const [password, setPassword] = useState('');
  const [passwordRequired, setPasswordRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  const loadInfo = useCallback(async (submittedPassword?: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.post(`/public/${encodeURIComponent(token)}`, {
        ...(submittedPassword ? { password: submittedPassword } : {}),
      });
      setInfo((response.data?.data ?? response.data) as PublicShareInfo);
      setPasswordRequired(false);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : 'This share link is unavailable.';
      if (message.toLowerCase().includes('password')) {
        setPasswordRequired(true);
        setError(submittedPassword ? 'The password was not accepted. Try again.' : null);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  const download = async (): Promise<void> => {
    setDownloading(true);
    setError(null);
    try {
      const response = await api.post(`/public/${encodeURIComponent(token)}/download`, {
        ...(password ? { password } : {}),
      }, { responseType: 'blob' });
      const contentDisposition = String(response.headers['content-disposition'] ?? '');
      const filename = contentDisposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
      const decodedFilename = filename?.[1]
        ? decodeURIComponent(filename[1])
        : filename?.[2] ?? info?.fileName ?? 'download';
      const blobUrl = URL.createObjectURL(response.data as Blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = decodedFilename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Download failed.');
      if (requestError instanceof Error && requestError.message.toLowerCase().includes('password')) {
        setPasswordRequired(true);
      }
    } finally {
      setDownloading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <section className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-sky-700">HAVEN secure share</p>
        <h1 className="mt-2 text-xl font-semibold text-slate-950">Shared file</h1>
        {loading && <p className="mt-4 text-sm text-slate-500" role="status">Checking share link…</p>}
        {error && <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
        {!loading && passwordRequired && (
          <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); void loadInfo(password); }}>
            <label className="block text-sm font-medium text-slate-700">
              Password
              <input
                className="dms-input mt-1 w-full"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.currentTarget.value)}
                required
              />
            </label>
            <button className="dms-button-primary w-full" type="submit" disabled={loading}>Unlock share</button>
          </form>
        )}
        {!loading && info && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="break-words text-sm font-semibold text-slate-900">{info.fileName}</p>
            <p className="mt-1 text-xs text-slate-500">{info.mimeType} · {formatBytes(info.sizeBytes)}</p>
            <button className="dms-button-primary mt-4 w-full" type="button" onClick={() => void download()} disabled={downloading}>
              {downloading ? 'Preparing download…' : 'Download file'}
            </button>
          </div>
        )}
        <p className="mt-5 text-xs leading-5 text-slate-500">Access, password, expiry, download limits, file availability, and workspace policies are checked by HAVEN for each request.</p>
      </section>
    </main>
  );
}
