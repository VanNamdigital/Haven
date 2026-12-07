import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { RefreshIcon } from '../icons';

function unwrap<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

type SharingPolicy = {
  allowPublicLinks: boolean;
  allowExternalUsers: boolean;
  requireLinkExpiry: boolean;
  requireLinkPassword: boolean;
  allowedDomains: string[];
};

type SecurityPolicy = {
  blockedFileExtensions: string[];
  maxFileSizeBytes: number;
  sessionTimeoutSeconds: number;
};

type SharingPolicyResponse = Partial<SharingPolicy> & { allowedExternalDomains?: string[] };
type SecurityPolicyResponse = Partial<SecurityPolicy> & { sessionTimeoutMinutes?: number };

const DEFAULT_SHARING_POLICY: SharingPolicy = {
  allowPublicLinks: true,
  allowExternalUsers: false,
  requireLinkExpiry: false,
  requireLinkPassword: false,
  allowedDomains: [],
};

const DEFAULT_SECURITY_POLICY: SecurityPolicy = {
  blockedFileExtensions: ['exe', 'bat', 'cmd', 'ps1', 'vbs', 'scr', 'msi'],
  maxFileSizeBytes: 5 * 1024 * 1024 * 1024,
  sessionTimeoutSeconds: 7 * 24 * 60 * 60,
};

function normalizeSharingPolicy(value: SharingPolicyResponse | null | undefined): SharingPolicy {
  return {
    allowPublicLinks: value?.allowPublicLinks ?? DEFAULT_SHARING_POLICY.allowPublicLinks,
    allowExternalUsers: value?.allowExternalUsers ?? DEFAULT_SHARING_POLICY.allowExternalUsers,
    requireLinkExpiry: value?.requireLinkExpiry ?? DEFAULT_SHARING_POLICY.requireLinkExpiry,
    requireLinkPassword: value?.requireLinkPassword ?? DEFAULT_SHARING_POLICY.requireLinkPassword,
    allowedDomains: value?.allowedDomains ?? value?.allowedExternalDomains ?? DEFAULT_SHARING_POLICY.allowedDomains,
  };
}

function normalizeSecurityPolicy(value: SecurityPolicyResponse | null | undefined): SecurityPolicy {
  return {
    blockedFileExtensions: value?.blockedFileExtensions ?? DEFAULT_SECURITY_POLICY.blockedFileExtensions,
    maxFileSizeBytes: value?.maxFileSizeBytes ?? DEFAULT_SECURITY_POLICY.maxFileSizeBytes,
    sessionTimeoutSeconds:
      value?.sessionTimeoutSeconds ??
      (value?.sessionTimeoutMinutes !== undefined
        ? Math.round(value.sessionTimeoutMinutes * 60)
        : DEFAULT_SECURITY_POLICY.sessionTimeoutSeconds),
  };
}

export function PolicyAdminPanel({
  showToast,
  onLoading,
  onError,
}: {
  showToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; message?: string }) => void;
  onLoading: (loading: boolean) => void;
  onError: (error: string | null) => void;
}): JSX.Element {
  const [sharing, setSharing] = useState<SharingPolicy | null>(null);
  const [security, setSecurity] = useState<SecurityPolicy | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const [allowedDomains, setAllowedDomains] = useState('');
  const [blockedExtensions, setBlockedExtensions] = useState('');
  const [maxFileSizeMb, setMaxFileSizeMb] = useState('');
  const [sessionTimeoutMin, setSessionTimeoutMin] = useState('');
  const onLoadingRef = useRef(onLoading);
  const onErrorRef = useRef(onError);
  onLoadingRef.current = onLoading;
  onErrorRef.current = onError;

  const loadPolicies = useCallback(async () => {
    setLoading(true);
    onLoadingRef.current(true);
    onErrorRef.current(null);
    try {
      const [sharingResponse, securityResponse] = await Promise.all([
        api.get('/admin/policies/sharing'),
        api.get('/admin/policies/security'),
      ]);
      const sp = normalizeSharingPolicy(unwrap<SharingPolicyResponse>(sharingResponse.data));
      const sec = normalizeSecurityPolicy(unwrap<SecurityPolicyResponse>(securityResponse.data));
      setSharing(sp);
      setSecurity(sec);
      setAllowedDomains(sp.allowedDomains.join(', '));
      setBlockedExtensions(sec.blockedFileExtensions.join(', '));
      setMaxFileSizeMb(String(Math.round(sec.maxFileSizeBytes / (1024 * 1024))));
      setSessionTimeoutMin(String(Math.round(sec.sessionTimeoutSeconds / 60)));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load policies.';
      onErrorRef.current(message);
    } finally {
      setLoading(false);
      onLoadingRef.current(false);
    }
  }, []);

  useEffect(() => {
    void loadPolicies();
  }, [loadPolicies]);

  const updateSharing = useCallback(
    async (patch: Partial<SharingPolicy>) => {
      setSavingKey('sharing');
      try {
        await api.patch('/admin/policies/sharing', patch);
        showToast({ tone: 'success', title: 'Policy saved', message: 'Sharing policy updated.' });
        await loadPolicies();
      } catch (err) {
        showToast({
          tone: 'error',
          title: 'Save failed',
          message: err instanceof Error ? err.message : 'Failed to update sharing policy.',
        });
      } finally {
        setSavingKey(null);
      }
    },
    [showToast, loadPolicies],
  );

  const updateSecurity = useCallback(
    async (patch: Partial<SecurityPolicy>) => {
      setSavingKey('security');
      try {
        await api.patch('/admin/policies/security', patch);
        showToast({ tone: 'success', title: 'Policy saved', message: 'Security policy updated.' });
        await loadPolicies();
      } catch (err) {
        showToast({
          tone: 'error',
          title: 'Save failed',
          message: err instanceof Error ? err.message : 'Failed to update security policy.',
        });
      } finally {
        setSavingKey(null);
      }
    },
    [showToast, loadPolicies],
  );

  const saveDomainList = useCallback(
    (value: string) => {
      const items = value
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      void updateSharing({
        allowedDomains: Array.from(new Set(items)),
      });
    },
    [updateSharing],
  );

  const saveBlockedExtensions = useCallback(
    (value: string) => {
      const items = value
        .split(',')
        .map((s) => s.trim().toLowerCase().replace(/^\./, ''))
        .filter(Boolean);
      void updateSecurity({
        blockedFileExtensions: Array.from(new Set(items)),
      });
    },
    [updateSecurity],
  );

  const saveMaxFileSize = useCallback(
    (value: string) => {
      const mb = Number(value);
      if (!Number.isFinite(mb) || mb <= 0) return;
      void updateSecurity({
        maxFileSizeBytes: Math.round(mb * 1024 * 1024),
      });
    },
    [updateSecurity],
  );

  const saveSessionTimeout = useCallback(
    (value: string) => {
      const min = Number(value);
      if (!Number.isFinite(min) || min <= 0) return;
      void updateSecurity({
        sessionTimeoutSeconds: Math.round(min * 60),
      });
    },
    [updateSecurity],
  );

  if (loading) return <></>;

  const disabled = savingKey !== null;

  return (
    <div className="p-4 space-y-6">
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sharing policy</p>
            <h3 className="mt-1 text-lg font-semibold text-slate-950">Global sharing controls</h3>
          </div>
          <button
            type="button"
            className="dms-button-secondary h-9"
            onClick={() => void loadPolicies()}
            disabled={disabled}
          >
            <RefreshIcon size={14} />
            Refresh
          </button>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <PolicyToggle
            label="Allow public links"
              checked={sharing?.allowPublicLinks ?? DEFAULT_SHARING_POLICY.allowPublicLinks}
            disabled={disabled}
            onChange={(checked) => void updateSharing({ allowPublicLinks: checked })}
          />
          <PolicyToggle
            label="Allow external users"
              checked={sharing?.allowExternalUsers ?? DEFAULT_SHARING_POLICY.allowExternalUsers}
            disabled={disabled}
            onChange={(checked) => void updateSharing({ allowExternalUsers: checked })}
          />
          <PolicyToggle
            label="Require link expiry"
              checked={sharing?.requireLinkExpiry ?? DEFAULT_SHARING_POLICY.requireLinkExpiry}
            disabled={disabled}
            onChange={(checked) => void updateSharing({ requireLinkExpiry: checked })}
          />
          <PolicyToggle
            label="Require link password"
              checked={sharing?.requireLinkPassword ?? DEFAULT_SHARING_POLICY.requireLinkPassword}
            disabled={disabled}
            onChange={(checked) => void updateSharing({ requireLinkPassword: checked })}
          />
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 p-3">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500" htmlFor="allowed-domains">
              Allowed domains
            </label>
            <textarea
              id="allowed-domains"
              rows={3}
              className="dms-focus mt-2 w-full resize-none rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
              value={allowedDomains}
              placeholder="contoso.com, fabrikam.com"
              disabled={disabled}
              onChange={(e) => setAllowedDomains(e.target.value)}
            />
            <button
              type="button"
              className="dms-button-secondary mt-2 h-8 text-xs"
              disabled={disabled || allowedDomains === (sharing?.allowedDomains ?? []).join(', ')}
              onClick={() => saveDomainList(allowedDomains)}
            >
              Save
            </button>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500" htmlFor="blocked-exts">
              Blocked file extensions
            </label>
            <textarea
              id="blocked-exts"
              rows={3}
              className="dms-focus mt-2 w-full resize-none rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
              value={blockedExtensions}
              placeholder="exe, bat, ps1, vbs"
              disabled={disabled}
              onChange={(e) => setBlockedExtensions(e.target.value)}
            />
            <button
              type="button"
              className="dms-button-secondary mt-2 h-8 text-xs"
              disabled={disabled || blockedExtensions === (security?.blockedFileExtensions ?? []).join(', ')}
              onClick={() => saveBlockedExtensions(blockedExtensions)}
            >
              Save
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="border-b border-slate-100 pb-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Security policy</p>
          <h3 className="mt-1 text-lg font-semibold text-slate-950">Global security controls</h3>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="block rounded-lg border border-slate-200 p-3">
            <span className="text-sm font-medium text-slate-700">
              Max file size (MB)
            </span>
            <input
              type="number"
              min={1}
              value={maxFileSizeMb}
              disabled={disabled}
              onChange={(e) => setMaxFileSizeMb(e.target.value)}
              onBlur={(e) => {
                if (e.target.value !== (security?.maxFileSizeBytes ? String(Math.round(security.maxFileSizeBytes / (1024 * 1024))) : '')) {
                  saveMaxFileSize(e.target.value);
                }
              }}
              className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            />
          </label>
          <label className="block rounded-lg border border-slate-200 p-3">
            <span className="text-sm font-medium text-slate-700">
              Session timeout (minutes)
            </span>
            <input
              type="number"
              min={1}
              value={sessionTimeoutMin}
              disabled={disabled}
              onChange={(e) => setSessionTimeoutMin(e.target.value)}
              onBlur={(e) => {
                if (e.target.value !== (security?.sessionTimeoutSeconds ? String(Math.round(security.sessionTimeoutSeconds / 60)) : '')) {
                  saveSessionTimeout(e.target.value);
                }
              }}
              className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800"
            />
          </label>
        </div>
      </div>
    </div>
  );
}

function PolicyToggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}): JSX.Element {
  return (
    <label className="dms-focus flex min-h-14 items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <span className="min-w-0 text-sm font-semibold text-slate-800">{label}</span>
      <input
        type="checkbox"
        className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-500"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.currentTarget.checked)}
      />
    </label>
  );
}
