import { t, useI18n, getStoredLocale } from '../lib/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { api } from '../lib/api';
import type {
  FileCommentAttachment,
  FileCommentThread,
  FileItem,
  WorkspaceMember,
} from '../lib/types';
import { useDialog, useToast } from './AppFeedback';
import { FileTypeIcon } from './FileTypeIcon';
import { MessageIcon, PaperclipIcon, PlusIcon, RefreshIcon } from './icons';
import { useCapabilityContext } from '../capabilities/CapabilityContext';
import { isCapabilityWritable } from '../capabilities/capabilityTypes';

type FileCommentsPanelProps = {
  file: FileItem | null;
  workspaceId: string | null;
  workspaceFiles: FileItem[];
  canComment: boolean;
  canCreateIssue: boolean;
  canManageTasks: boolean;
  compact?: boolean;
  onChanged?: () => void;
};

function unwrapPayload<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

function formatDateTime(value: string): string {
  const locale = getStoredLocale();
  try {
    return new Date(value).toLocaleString(locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return value;
  }
}

function formatBytes(value: string | number | null | undefined): string {
  const locale = getStoredLocale();
  const bytes = Number(value ?? 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', t(locale, 'admin.policies.mb'), t(locale, 'admin.quotas.gb'), 'TB'];
  let size = bytes;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(size >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}

function memberLabel(member: WorkspaceMember): string {
  return member.user?.name || member.user?.email || member.userId;
}

export function FileCommentsPanel({
  file,
  workspaceId,
  workspaceFiles,
  canComment,
  canCreateIssue,
  canManageTasks,
  compact = false,
  onChanged,
}: FileCommentsPanelProps): JSX.Element {
  const { locale } = useI18n();
  const dialog = useDialog();
  const { showToast } = useToast();
  const capabilityContext = useCapabilityContext();
  // File comments are owned by the Issues capability on the backend. Keep the
  // legacy permission props as the second half of the client-side affordance,
  // but do not offer a mutation after a profile turns the capability off.
  const canWriteIssues = isCapabilityWritable(capabilityContext.capabilities, 'issues');
  const canWriteTasks = isCapabilityWritable(capabilityContext.capabilities, 'tasks');
  const effectiveCanComment = canComment && canWriteIssues;
  const effectiveCanCreateIssue = canCreateIssue && canWriteIssues;
  const effectiveCanManageTasks = canManageTasks && canWriteTasks;
  const [thread, setThread] = useState<FileCommentThread | null>(null);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [draft, setDraft] = useState('');
  const [attachmentFileId, setAttachmentFileId] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionIndex, setMentionIndex] = useState(-1);
  const [showMentions, setShowMentions] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const attachableFiles = useMemo(
    () =>
      workspaceFiles
        .filter((item) => item.workspaceId === workspaceId)
        .filter((item) => item.antivirusScanStatus === 'clean')
        .sort((left, right) => left.name.localeCompare(right.name)),
    [workspaceFiles, workspaceId],
  );

  const load = useCallback(async (): Promise<void> => {
    if (!file) {
      setThread(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [commentsResponse, membersResponse] = await Promise.all([
        api.get(`/files/${file.id}/comments`),
        workspaceId && (effectiveCanCreateIssue || effectiveCanManageTasks)
          ? api.get(`/workspaces/${workspaceId}/members`)
          : Promise.resolve({ data: [] }),
      ]);
      setThread(unwrapPayload<FileCommentThread>(commentsResponse.data));
      setMembers(unwrapPayload<WorkspaceMember[]>(membersResponse.data));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, 'cde.failedToLoadComments'));
    } finally {
      setLoading(false);
    }
  }, [effectiveCanCreateIssue, effectiveCanManageTasks, file, workspaceId, locale]);

  useEffect(() => {
    setDraft('');
    setAttachmentFileId('');
    load().catch(() => undefined);
  }, [load]);

  const mentionableMembers = useMemo(
    () => members.filter((m) => m.user?.name || m.user?.email),
    [members],
  );

  const filteredMentions = useMemo(() => {
    if (!mentionQuery) return mentionableMembers;
    const q = mentionQuery.toLowerCase();
    return mentionableMembers.filter(
      (m) =>
        (m.user?.name ?? '').toLowerCase().includes(q) ||
        (m.user?.email ?? '').toLowerCase().includes(q),
    );
  }, [mentionQuery, mentionableMembers]);

  const handleDraftChange = (value: string) => {
    const atPos = value.lastIndexOf('@', value.length - 1);
    const beforeAt = atPos > 0 ? value[atPos - 1] : '';
    if (atPos >= 0 && (atPos === 0 || beforeAt === ' ' || beforeAt === '\n')) {
      const afterAt = value.slice(atPos + 1);
      const wordEnd = afterAt.search(/[^a-zA-Z0-9@._-]/);
      const query = wordEnd < 0 ? afterAt : afterAt.slice(0, wordEnd);
      if (query.length <= 30) {
        setMentionQuery(query);
        setMentionIndex(-1);
        setShowMentions(true);
      } else {
        setShowMentions(false);
      }
    } else {
      setShowMentions(false);
    }
    setDraft(value);
  };

  const insertMention = (member: WorkspaceMember) => {
    const atPos = draft.lastIndexOf('@', draft.length - 1);
    const beforePart = draft.slice(0, atPos);
    const afterPart = draft.slice(atPos + 1 + mentionQuery.length);
    const mention = (member.user?.name ?? member.user?.email ?? member.userId).split(' ')[0];
    const newDraft = `${beforePart}@${mention} ${afterPart}`;
    setDraft(newDraft);
    setShowMentions(false);
    setMentionQuery('');
    textareaRef.current?.focus();
  };

  const handleMentionKeyDown = (event: React.KeyboardEvent) => {
    if (!showMentions || filteredMentions.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setMentionIndex((prev) => (prev < filteredMentions.length - 1 ? prev + 1 : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setMentionIndex((prev) => (prev > 0 ? prev - 1 : filteredMentions.length - 1));
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      if (mentionIndex >= 0 && mentionIndex < filteredMentions.length) {
        event.preventDefault();
        insertMention(filteredMentions[mentionIndex]);
      }
    } else if (event.key === 'Escape') {
      setShowMentions(false);
    }
  };

  const sendComment = async (): Promise<void> => {
    if (!file || !draft.trim() || !effectiveCanComment) return;
    setSaving(true);
    try {
      await api.post(`/files/${file.id}/comments`, {
        message: draft.trim(),
        ...(attachmentFileId ? { attachmentFileIds: [attachmentFileId] } : {}),
      });
      setDraft('');
      setAttachmentFileId('');
      await load();
      onChanged?.();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.commentFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotAddComment'),
      });
    } finally {
      setSaving(false);
    }
  };

  const createIssue = async (): Promise<void> => {
    if (!file || !effectiveCanCreateIssue) return;
    const assigneeOptions = [
      { value: '', label: t(locale, 'cde.unassigned') },
      ...members.map((member) => ({ value: member.userId, label: memberLabel(member) })),
    ];
    const values = await dialog.prompt({
      title: t(locale, 'cde.createIssue'),
      submitLabel: t(locale, 'cde.create'),
      fields: [
        { name: 'title', label: t(locale, 'cde.title'), required: true },
        { name: 'description', label: t(locale, 'transmittal.description'), type: 'textarea', required: true },
        {
          name: 'assignedTo',
          label: t(locale, 'cde.assignee'),
          type: 'select',
          options: assigneeOptions,
        },
      ],
    });
    if (!values?.title || !values.description) return;
    try {
      await api.post('/issues', {
        workspaceId: file.workspaceId,
        targetType: 'file',
        targetId: file.id,
        title: values.title.trim(),
        description: values.description.trim(),
        ...(values.assignedTo ? { assignedTo: values.assignedTo } : {}),
      });
      showToast({ tone: 'success', title: t(locale, 'cde.issueCreated'), message: file.name });
      onChanged?.();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.issueFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.failedToCreateIssue'),
      });
    }
  };

  const createTask = async (): Promise<void> => {
    if (!file || !effectiveCanManageTasks) return;
    const assigneeOptions = [
      { value: '', label: t(locale, 'cde.unassigned') },
      ...members.map((member) => ({ value: member.userId, label: memberLabel(member) })),
    ];
    const values = await dialog.prompt({
      title: t(locale, 'cde.createTask'),
      submitLabel: t(locale, 'cde.create'),
      fields: [
        { name: 'title', label: t(locale, 'cde.title'), defaultValue: t(locale, 'cde.review0', file.name), required: true },
        { name: 'description', label: t(locale, 'transmittal.description'), type: 'textarea' },
        {
          name: 'assigneeId',
          label: t(locale, 'cde.assignee'),
          type: 'select',
          options: assigneeOptions,
        },
      ],
    });
    if (!values?.title) return;
    try {
      await api.post('/tasks', {
        workspaceId: file.workspaceId,
        title: values.title.trim(),
        description: values.description?.trim() ?? '',
        taskType: 'issue',
        relatedFileId: file.id,
        ...(values.assigneeId ? { assigneeId: values.assigneeId } : {}),
      });
      showToast({ tone: 'success', title: t(locale, 'cde.taskCreated'), message: t(locale, 'cde.addedToKanban') });
      onChanged?.();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.taskFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotCreateTask'),
      });
    }
  };

  const comments = thread?.comments ?? [];

  return (
    <section className={clsx('dms-panel flex flex-col overflow-hidden', compact ? 'min-h-72' : 'min-h-[28rem]')}>
      <div className="border-b border-slate-100 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <MessageIcon size={14} />
              {t(locale, 'transmittal.comments')}
            </p>
            <p className="mt-1 truncate text-sm font-semibold text-slate-900">
              {file?.name ?? t(locale, 'cde.noFileSelected')}
            </p>
          </div>
          <button
            type="button"
            className="dms-button-secondary h-8 px-2"
            onClick={() => load().catch(() => undefined)}
            disabled={!file || loading}
            title={t(locale, 'cde.refreshComments')}
          >
            <RefreshIcon size={13} className={clsx(loading && 'animate-spin')} />
          </button>
        </div>
        {file && (effectiveCanCreateIssue || effectiveCanManageTasks) && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            {effectiveCanCreateIssue && (
              <button type="button" className="dms-button-secondary h-8 text-xs" onClick={createIssue}>
                <PlusIcon size={13} />
                {t(locale, 'cde.issue')}
              </button>
            )}
            {effectiveCanManageTasks && (
              <button type="button" className="dms-button-secondary h-8 text-xs" onClick={createTask}>
                <PlusIcon size={13} />
                {t(locale, 'cde.task')}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {!file && (
          <p className="rounded-md border border-dashed border-slate-200 p-3 text-sm text-slate-500">
            {t(locale, 'cde.selectAFileToViewComments')}
          </p>
        )}
        {file && loading && <p className="text-sm text-slate-500">{t(locale, 'cde.loadingComments')}</p>}
        {file && error && (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        {file && !loading && !error && comments.length === 0 && (
          <p className="rounded-md border border-dashed border-slate-200 p-3 text-sm text-slate-500">
            {t(locale, 'cde.noCommentsYet')}
          </p>
        )}
        {comments.map((comment) => (
          <article key={comment.id} className="rounded-md border border-slate-200 bg-white p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 truncate text-sm font-semibold text-slate-900">
                {comment.senderName ?? t(locale, 'transmittal.recipientUser')}
              </p>
              <time className="shrink-0 text-[11px] text-slate-400">
                {formatDateTime(comment.createdAt)}
              </time>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-5 text-slate-700">{comment.message}</p>
            {(comment.attachments ?? []).length > 0 && (
              <div className="mt-3 space-y-2">
                {comment.attachments?.map((attachment) => (
                  <AttachmentRow key={attachment.id} attachment={attachment} />
                ))}
              </div>
            )}
          </article>
        ))}
      </div>

      {file && effectiveCanComment && (
        <div className="border-t border-slate-100 p-3">
          <div className="relative">
            {showMentions && filteredMentions.length > 0 && (
              <ul className="absolute bottom-full left-0 z-10 mb-1 max-h-32 w-full overflow-y-auto rounded-md border border-slate-200 bg-white shadow-lg">
                {filteredMentions.map((member, idx) => (
                  <li key={member.id}>
                    <button
                      type="button"
                      className={`w-full px-3 py-1.5 text-left text-sm transition-colors ${
                        idx === mentionIndex ? 'bg-sky-50 text-sky-800' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                      onMouseDown={() => insertMention(member)}
                    >
                      <span className="font-medium">{member.user?.name ?? member.user?.email ?? member.userId}</span>
                      {member.user?.email && member.user?.name && (
                        <span className="ml-2 text-xs text-slate-400">{member.user.email}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(event) => handleDraftChange(event.currentTarget.value)}
              onKeyDown={handleMentionKeyDown}
              className="dms-focus min-h-24 w-full resize-y rounded-md border border-slate-200 px-3 py-2 text-sm leading-5 text-slate-800 placeholder:text-slate-400"
              placeholder={t(locale, 'cde.writeACommentTypeToMentionSomeone')}
            />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <select
              value={attachmentFileId}
              onChange={(event) => setAttachmentFileId(event.currentTarget.value)}
              className="dms-focus min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-2 text-xs text-slate-700"
            >
              <option value="">{t(locale, 'cde.noAttachment')}</option>
              {attachableFiles.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="dms-button-primary h-9 shrink-0 px-3 text-xs"
              onClick={sendComment}
              disabled={saving || !draft.trim()}
            >
              {t(locale, 'transmittal.send')}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function AttachmentRow({ attachment }: { attachment: FileCommentAttachment }): JSX.Element {
  const { locale } = useI18n();
  const file = attachment.file;
  return (
    <div className="flex items-center gap-2 rounded-md border border-slate-100 bg-slate-50 px-2 py-2">
      {file ? (
        <FileTypeIcon extension={file.extension} mimeType={file.mimeType} />
      ) : (
        <PaperclipIcon size={15} />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-semibold text-slate-800">{file?.name ?? t(locale, 'cde.attachment')}</p>
        <p className="text-[11px] text-slate-500">{formatBytes(file?.sizeBytes)}</p>
      </div>
    </div>
  );
}
