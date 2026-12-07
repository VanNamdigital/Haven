import { t } from '../../lib/i18n';
import type { SupportedLocale } from '../../lib/i18n';
import {
  PlusIcon,
  XIcon,
} from '../icons';
import type { WorkspaceMember } from '../../lib/types';

export interface RecipientDraft {
  localId: string;
  recipientType: string;
  userId: string;
  userName: string;
  userEmail: string;
  orgName: string;
  orgEmail: string;
  role: string;
  isPrimary: boolean;
}

const ROLE_OPTIONS = [
  { value: 'to', labelKey: 'transmittal.roleTo' } as const,
  { value: 'cc', labelKey: 'transmittal.roleCc' } as const,
  { value: 'reviewer', labelKey: 'transmittal.roleReviewer' } as const,
  { value: 'approver', labelKey: 'transmittal.roleApprover' } as const,
];

export function RecipientSelector({
  recipients,
  locale,
  members,
  onAdd,
  onUpdate,
  onRemove,
}: {
  recipients: RecipientDraft[];
  locale: SupportedLocale;
  members: WorkspaceMember[];
  onAdd: () => void;
  onUpdate: (localId: string, patch: Partial<RecipientDraft>) => void;
  onRemove: (localId: string) => void;
}): JSX.Element {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-950">{t(locale, 'transmittal.recipients')}</h3>
          <p className="mt-1 text-sm text-slate-500">{t(locale, 'transmittal.addRecipientsHint')}</p>
        </div>
        <button type="button" className="dms-button-secondary" onClick={onAdd}>
          <PlusIcon size={14} />
          {t(locale, 'transmittal.addRecipient')}
        </button>
      </div>
      <div className="mt-4 space-y-3">
        {recipients.map((rec) => (
          <div key={rec.localId} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="grid flex-1 gap-3 md:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.recipientType')}</span>
                  <select
                    value={rec.recipientType}
                    onChange={(e) => onUpdate(rec.localId, { recipientType: e.currentTarget.value })}
                    className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="user">{t(locale, 'transmittal.recipientUser')}</option>
                    <option value="organization">{t(locale, 'transmittal.recipientOrganization')}</option>
                  </select>
                </label>
                {rec.recipientType === 'user' ? (
                  <label className="block md:col-span-2">
                    <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.recipientUser')}</span>
                    <select
                      value={rec.userId}
                      onChange={(e) => onUpdate(rec.localId, { userId: e.currentTarget.value })}
                      className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      {members.length > 0 ? (
                        members.map((m) => (
                          <option key={m.userId} value={m.userId}>
                            {m.user?.name ? `${m.user.name} (${m.user.email})` : m.user?.email ?? m.userId}
                          </option>
                        ))
                      ) : (
                        <option value="">{t(locale, 'transmittal.noMembersAvailable')}</option>
                      )}
                    </select>
                  </label>
                ) : (
                  <>
                    <label className="block">
                      <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.orgName')}</span>
                      <input
                        value={rec.orgName}
                        onChange={(e) => onUpdate(rec.localId, { orgName: e.currentTarget.value })}
                        className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.orgEmail')}</span>
                      <input
                        value={rec.orgEmail}
                        onChange={(e) => onUpdate(rec.localId, { orgEmail: e.currentTarget.value })}
                        type="email"
                        className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </label>
                  </>
                )}
                <label className="block">
                  <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.role')}</span>
                  <select
                    value={rec.role}
                    onChange={(e) => onUpdate(rec.localId, { role: e.currentTarget.value })}
                    className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{t(locale, opt.labelKey)}</option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2 pt-5">
                  <input
                    type="checkbox"
                    checked={rec.isPrimary}
                    onChange={(e) => onUpdate(rec.localId, { isPrimary: e.currentTarget.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-sky-700"
                  />
                  <span className="text-sm text-slate-700">{t(locale, 'transmittal.isPrimary')}</span>
                </label>
              </div>
              <button
                type="button"
                onClick={() => onRemove(rec.localId)}
                className="dms-focus rounded-md p-1 text-slate-400 hover:text-red-600"
              >
                <XIcon size={16} />
              </button>
            </div>
          </div>
        ))}
        {recipients.length === 0 && (
          <p className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-center text-sm text-slate-500">
            {t(locale, 'transmittal.noRecipients')}
          </p>
        )}
      </div>
    </section>
  );
}
