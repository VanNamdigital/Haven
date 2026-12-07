import { t, useI18n, getStoredLocale, type TranslationKey } from '../../lib/i18n';
import { cdeValueLabel } from '../../lib/cdeLabels';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { api } from '../../lib/api';
import { InformationManagementPanel } from '../presets/InformationManagementPanel';
import { formatDateTime } from '../../lib/i18n';
import { unwrapListPayload } from '../../lib/pagination';
import { useWorkspaceRealtime } from '../../lib/realtime';
import type {
  FileItem,
  TaskBoard,
  TaskItem,
  WorkflowInstance,
  WorkflowTemplate,
  WorkspaceMember,
  WorkspaceDocumentLink,
} from '../../lib/types';
import type { SupportedLocale } from '../../lib/i18n';
import { useDialog, useToast } from '../../components/AppFeedback';
import { WorkflowStepDiagram } from '../../components/WorkflowStepDiagram';
import {
  ActivityIcon,
  AlertTriangleIcon,
  CheckIcon,
  DownloadIcon,
  InboxIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  XIcon,
} from '../../components/icons';

type PanelProps = {
  workspaceId: string | null;
  locale: SupportedLocale;
  timeZone: string;
};

type TaskMode = 'my-tasks' | 'kanban' | 'approval-inbox';
type TaskScope = 'mine' | 'assigned-by-me' | 'overdue' | 'completed';
type ApprovalTaskAction = 'approve' | 'request-changes' | 'reject';
type WorkflowAction = 'approve' | 'reject' | 'request-changes' | 'cancel' | 'resubmit' | 'remind';

const KANBAN_COLUMNS: Array<{ status: string; labelKey: TranslationKey }> = [
  { status: 'todo', labelKey: 'cde.toDo' },
  { status: 'in_progress', labelKey: 'transmittal.reviewInProgress' },
  { status: 'waiting_approval', labelKey: 'cde.waitingApproval' },
  { status: 'needs_changes', labelKey: 'cde.needsChanges' },
  { status: 'done', labelKey: 'cde.done' },
  { status: 'rejected', labelKey: 'transmittal.statusRejected' },
];

const TASK_STATUS_OPTIONS: Array<{ value: string; labelKey: TranslationKey }> = [
  { value: 'all', labelKey: 'transmittal.allStatuses' },
  ...KANBAN_COLUMNS.map((column) => ({ value: column.status, labelKey: column.labelKey })),
  { value: 'waiting', labelKey: 'cde.waiting' },
  { value: 'blocked', labelKey: 'cde.blocked' },
  { value: 'cancelled', labelKey: 'transmittal.statusCancelled' },
  { value: 'overdue', labelKey: 'transmittal.statusOverdue' },
];

const PRIORITY_OPTIONS: Array<{ value: string; labelKey: TranslationKey }> = [
  { value: 'all', labelKey: 'cde.allPriorities' },
  { value: 'urgent', labelKey: 'transmittal.priorityUrgent' },
  { value: 'high', labelKey: 'transmittal.priorityHigh' },
  { value: 'normal', labelKey: 'transmittal.priorityNormal' },
  { value: 'low', labelKey: 'transmittal.priorityLow' },
];

const TASK_SCOPE_OPTIONS: Array<{ value: TaskScope; labelKey: TranslationKey }> = [
  { value: 'mine', labelKey: 'cde.assignedToMe' },
  { value: 'assigned-by-me', labelKey: 'cde.createdByMe' },
  { value: 'overdue', labelKey: 'transmittal.statusOverdue' },
  { value: 'completed', labelKey: 'transmittal.reviewCompleted' },
];

const APPROVAL_FILTER_OPTIONS: Array<{ value: string; labelKey: TranslationKey }> = [
  { value: 'actionable', labelKey: 'cde.actionable' },
  { value: 'all', labelKey: 'cde.allApprovals' },
  { value: 'waiting_approval', labelKey: 'cde.waitingApproval' },
  { value: 'overdue', labelKey: 'transmittal.statusOverdue' },
  { value: 'needs_changes', labelKey: 'cde.needsChanges' },
  { value: 'done', labelKey: 'transmittal.statusApproved' },
  { value: 'rejected', labelKey: 'transmittal.statusRejected' },
];

const WORKFLOW_STATUS_OPTIONS: Array<{ value: string; labelKey: TranslationKey }> = [
  { value: 'all', labelKey: 'cde.allWorkflows' },
  { value: 'waiting_approval', labelKey: 'cde.waitingApproval' },
  { value: 'waiting_changes', labelKey: 'cde.waitingChanges' },
  { value: 'running', labelKey: 'cde.running' },
  { value: 'approved', labelKey: 'transmittal.statusApproved' },
  { value: 'rejected', labelKey: 'transmittal.statusRejected' },
  { value: 'cancelled', labelKey: 'transmittal.statusCancelled' },
];

const WORKFLOW_APPROVAL_MODE_OPTIONS: Array<{ value: string; labelKey: TranslationKey }> = [
  { value: 'single', labelKey: 'cde.single' },
  { value: 'all_required', labelKey: 'cde.allRequired' },
  { value: 'any_one', labelKey: 'cde.anyOne' },
  { value: 'majority', labelKey: 'cde.majority' },
];

const ACTIVE_WORKFLOW_STATUSES = new Set(['running', 'waiting_approval', 'waiting_changes']);

const WORKSPACE_ROLE_OPTIONS = [
  'owner',
  'manager',
  'workspace_admin',
  'editor',
  'contributor',
  'viewer',
  'guest',
];

const TASK_REALTIME_EVENTS = [
  'task.created',
  'task.updated',
  'task.moved',
  'task.deleted',
  'task.comment.created',
  'task.attachment.created',
  'task.attachment.deleted',
] as const;

const WORKFLOW_REALTIME_EVENTS = [
  'workflow.submitted',
  'workflow.approved_step',
  'workflow.rejected',
  'workflow.changes_requested',
  'workflow.cancelled',
  'workflow.resubmitted',
  'workflow.reminded',
  'workflow.delegated',
  'workflow.approved',
  'workflow.advanced',
  'workflow.document_link.created',
  'workflow.document_link.deleted',
] as const;

const REPORT_REALTIME_EVENTS = [...TASK_REALTIME_EVENTS, ...WORKFLOW_REALTIME_EVENTS] as const;

type WorkflowStepDraft = {
  localId: string;
  stepOrder: number;
  name: string;
  description: string;
  approvalMode: string;
  assigneeType: string;
  assigneeValue: string;
  deadlineHours: string;
  allowReject: boolean;
  allowRequestChanges: boolean;
  allowDelegate: boolean;
};

function unwrapPayload<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

function formatDate(
  value: string | null | undefined,
  locale: SupportedLocale,
  timeZone: string,
): string {
  return value ? formatDateTime(value, locale, timeZone) : t(locale, 'cde.noDueDate');
}

function humanize(value: string | null | undefined, locale = getStoredLocale()): string {
  return cdeValueLabel(locale, value);
}

function statusTone(status: string): string {
  if (['done', 'approved', 'clean', 'resolved'].includes(status))
    return 'bg-emerald-50 text-emerald-700 ring-emerald-100';
  if (['rejected', 'cancelled', 'infected', 'failed'].includes(status))
    return 'bg-red-50 text-red-700 ring-red-100';
  if (['waiting_approval', 'needs_changes', 'waiting_changes', 'overdue'].includes(status))
    return 'bg-amber-50 text-amber-700 ring-amber-100';
  return 'bg-slate-50 text-slate-700 ring-slate-200';
}

function priorityTone(priority: string): string {
  if (priority === 'urgent') return 'bg-red-50 text-red-700 ring-red-100';
  if (priority === 'high') return 'bg-orange-50 text-orange-700 ring-orange-100';
  if (priority === 'low') return 'bg-slate-50 text-slate-600 ring-slate-200';
  return 'bg-blue-50 text-blue-700 ring-blue-100';
}

function parseTaskDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isTaskOverdue(task: TaskItem): boolean {
  const dueDate = parseTaskDate(task.dueDate);
  if (!dueDate || ['done', 'rejected', 'cancelled'].includes(task.status)) return false;
  return dueDate.getTime() < Date.now();
}

function isTaskDueToday(task: TaskItem): boolean {
  const dueDate = parseTaskDate(task.dueDate);
  if (!dueDate) return false;
  const now = new Date();
  return (
    dueDate.getFullYear() === now.getFullYear() &&
    dueDate.getMonth() === now.getMonth() &&
    dueDate.getDate() === now.getDate()
  );
}

function matchesTaskSearch(task: TaskItem, query: string): boolean {
  if (!query) return true;
  const haystack = [
    task.title,
    task.description,
    task.taskType,
    task.status,
    task.priority,
    task.assigneeName,
    task.reporterName,
    task.createdByName,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(query);
}

function recordValue(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function formatBytes(value: string | number | null | undefined): string {
  const bytes = Number(value ?? 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  return `${size.toFixed(size >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

function fileOptionLabel(file: FileItem): string {
  return `${file.name} (${formatBytes(file.sizeBytes)})`;
}

function parseMetadataInput(value: string | undefined): Record<string, unknown> {
  const locale = getStoredLocale();
  const trimmed = value?.trim();
  if (!trimmed) return {};
  const parsed = JSON.parse(trimmed) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(t(locale, 'cde.metadataMustBeAValidJsonObject'));
  }
  return parsed as Record<string, unknown>;
}

function metadataChips(metadata: Record<string, unknown> | undefined, limit = 3): string[] {
  if (!metadata) return [];
  return Object.entries(metadata)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .slice(0, limit)
    .map(([key, value]) => `${humanize(key)}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`);
}

function documentLinkTitle(link: WorkspaceDocumentLink): string {
  return link.label || link.file?.name || link.fileId;
}

function documentLinkVersion(link: WorkspaceDocumentLink): string {
  const locale = getStoredLocale();
  if (link.file?.versionNumber) return `v${link.file.versionNumber}`;
  if (link.fileVersionId) return link.fileVersionId.slice(0, 8);
  return t(locale, 'cde.current');
}

function primaryTaskDocument(task: TaskItem): {
  name: string;
  version: string;
  status: string;
  type: string;
  size: string;
  extraCount: number;
} | null {
  const locale = getStoredLocale();
  const link = task.documentLinks?.[0];
  const file = link?.file ?? task.relatedFile ?? null;
  if (!file && !task.relatedFileId) return null;

  const versionNumber = file?.versionNumber ?? task.relatedFile?.versionNumber ?? null;
  const versionId = link?.fileVersionId ?? task.relatedFileVersionId ?? file?.versionId ?? null;
  const status = file?.versionStatus ?? task.relatedFile?.versionStatus ?? 'linked';

  return {
    name: file?.name ?? task.relatedFileId ?? t(locale, 'cde.linkedDocument'),
    version: versionNumber ? `v${versionNumber}` : versionId ? versionId.slice(0, 8) : t(locale, 'cde.current'),
    status,
    type: file?.mimeType ?? 'document',
    size: formatBytes(file?.sizeBytes),
    extraCount: Math.max((task.documentLinks?.length ?? 0) - 1, 0),
  };
}

function workflowCanApprove(status: string): boolean {
  return status === 'waiting_approval' || status === 'running';
}

function workflowCanCancel(status: string): boolean {
  return ACTIVE_WORKFLOW_STATUSES.has(status);
}

function useRealtimeReload(
  workspaceId: string | null,
  load: () => Promise<void>,
  events: readonly string[],
): void {
  const reloadTimerRef = useRef<number | null>(null);

  const scheduleLoad = useCallback(() => {
    if (reloadTimerRef.current) {
      window.clearTimeout(reloadTimerRef.current);
    }
    reloadTimerRef.current = window.setTimeout(() => {
      reloadTimerRef.current = null;
      load().catch(() => undefined);
    }, 250);
  }, [load]);

  useEffect(
    () => () => {
      if (reloadTimerRef.current) {
        window.clearTimeout(reloadTimerRef.current);
      }
    },
    [],
  );

  useWorkspaceRealtime({ workspaceId, events, onEvent: scheduleLoad });
}

export function TaskWorkspacePanel({
  workspaceId,
  mode,
  locale,
  timeZone,
}: PanelProps & { mode: TaskMode }): JSX.Element {
  const dialog = useDialog();
  const { showToast } = useToast();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [boards, setBoards] = useState<TaskBoard[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<string | null>(null);
  const [taskScope, setTaskScope] = useState<TaskScope>('mine');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [approvalFilter, setApprovalFilter] = useState('actionable');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBoardId, setSelectedBoardId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const memberOptions = useMemo(
    () =>
      members.map((member) => ({
        value: member.userId,
        label: member.user?.name
          ? `${member.user.name} (${member.user.email})`
          : (member.user?.email ?? member.userId),
      })),
    [members],
  );

  const loadWorkspaceFileOptions = useCallback(async (): Promise<FileItem[]> => {
    if (!workspaceId) return [];
    const response = await api.get('/search', {
      params: { workspaceId, limit: 100 },
    });
    return unwrapListPayload<FileItem>(response.data);
  }, [workspaceId]);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = { workspaceId, limit: '500' };
      if (mode === 'my-tasks') params.scope = taskScope;
      if (mode === 'kanban' && selectedBoardId) params.boardId = selectedBoardId;
      if (mode !== 'approval-inbox' && statusFilter !== 'all') params.status = statusFilter;
      if (priorityFilter !== 'all') params.priority = priorityFilter;
      if (mode === 'approval-inbox') {
        params.scope = 'mine';
        params.taskType = 'approval';
        if (!['actionable', 'all'].includes(approvalFilter)) {
          params.status = approvalFilter;
        }
      }
      const [tasksRes, boardsRes, membersRes] = await Promise.all([
        api.get('/tasks', { params }),
        api.get('/boards', { params: { workspaceId } }),
        api.get(`/workspaces/${workspaceId}/members`),
      ]);
      setTasks(unwrapListPayload<TaskItem>(tasksRes.data));
      setBoards(unwrapPayload<TaskBoard[]>(boardsRes.data));
      setMembers(unwrapPayload<WorkspaceMember[]>(membersRes.data));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, 'cde.taskDataIsUnavailable'));
    } finally {
      setLoading(false);
    }
  }, [approvalFilter, mode, priorityFilter, selectedBoardId, statusFilter, taskScope, workspaceId, locale]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);
  useRealtimeReload(workspaceId, load, TASK_REALTIME_EVENTS);

  useEffect(() => {
    if (mode !== 'kanban' || selectedBoardId || boards.length === 0) return;
    setSelectedBoardId(boards[0].id);
  }, [boards, mode, selectedBoardId]);

  const createTask = async (): Promise<void> => {
    if (!workspaceId) return;
    const fileOptions = await loadWorkspaceFileOptions();
    const values = await dialog.prompt({
      title: t(locale, 'cde.createTask'),
      submitLabel: t(locale, 'cde.create'),
      fields: [
        { name: 'title', label: t(locale, 'cde.title'), required: true },
        { name: 'description', label: t(locale, 'transmittal.description'), type: 'textarea' },
        {
          name: 'assigneeId',
          label: t(locale, 'cde.assignee'),
          type: 'select',
          options: memberOptions.length > 0 ? memberOptions : [{ value: '', label: t(locale, 'cde.unassigned') }],
        },
        {
          name: 'priority',
          label: t(locale, 'transmittal.priority'),
          type: 'select',
          defaultValue: 'normal',
          options: [
            { value: 'low', label: t(locale, 'transmittal.priorityLow') },
            { value: 'normal', label: t(locale, 'transmittal.priorityNormal') },
            { value: 'high', label: t(locale, 'transmittal.priorityHigh') },
            { value: 'urgent', label: t(locale, 'transmittal.priorityUrgent') },
          ],
        },
        { name: 'dueDate', label: t(locale, 'transmittal.dueDate'), placeholder: '2026-05-01T09:00:00+07:00' },
        {
          name: 'relatedFileId',
          label: t(locale, 'cde.workspaceDocument'),
          type: 'select',
          options: [
            { value: '', label: t(locale, 'cde.noLinkedDocument') },
            ...fileOptions.map((file) => ({ value: file.id, label: fileOptionLabel(file) })),
          ],
        },
      ],
    });
    if (!values?.title) return;
    try {
      await api.post('/tasks', {
        workspaceId,
        boardId: mode === 'kanban' && selectedBoardId ? selectedBoardId : undefined,
        title: values.title,
        description: values.description,
        assigneeId: values.assigneeId || undefined,
        priority: values.priority || 'normal',
        dueDate: values.dueDate || undefined,
        relatedFileId: values.relatedFileId || undefined,
      });
      showToast({ tone: 'success', title: t(locale, 'cde.taskCreated') });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.taskCreationFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotCreateTask'),
      });
    }
  };

  const createBoard = async (): Promise<void> => {
    if (!workspaceId) return;
    const values = await dialog.prompt({
      title: t(locale, 'cde.createKanbanBoard'),
      submitLabel: t(locale, 'cde.createBoard'),
      fields: [
        { name: 'name', label: t(locale, 'cde.boardName'), required: true },
        { name: 'description', label: t(locale, 'transmittal.description'), type: 'textarea' },
      ],
    });
    if (!values?.name) return;
    try {
      const response = await api.post('/boards', {
        workspaceId,
        name: values.name,
        description: values.description,
      });
      const board = unwrapPayload<TaskBoard>(response.data);
      setSelectedBoardId(board.id);
      showToast({ tone: 'success', title: t(locale, 'cde.kanbanBoardCreated'), message: board.name });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.boardCreationFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotCreateBoard'),
      });
    }
  };

  const refreshSelectedTask = async (taskId: string): Promise<void> => {
    if (selectedTask?.id !== taskId) return;
    const detail = await api.get(`/tasks/${taskId}`);
    setSelectedTask(unwrapPayload<TaskItem>(detail.data));
  };

  const updateTaskStatus = async (task: TaskItem, status: string): Promise<void> => {
    try {
      await api.put(`/tasks/${task.id}`, { status });
      showToast({ tone: 'success', title: t(locale, 'cde.taskUpdated'), message: humanize(status) });
      await load();
      await refreshSelectedTask(task.id);
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.taskUpdateFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotUpdateTask'),
      });
    }
  };

  const moveTask = async (task: TaskItem, status: string): Promise<void> => {
    const boardId = selectedBoardId || task.boardId || boards[0]?.id || null;
    try {
      await api.put(`/tasks/${task.id}/move`, { status, boardId });
      showToast({ tone: 'success', title: t(locale, 'cde.taskMoved'), message: humanize(status) });
      await load();
      await refreshSelectedTask(task.id);
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.taskMoveFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotMoveTask'),
      });
    } finally {
      setDraggingTaskId(null);
      setDragOverStatus(null);
    }
  };

  const openTask = async (task: TaskItem): Promise<void> => {
    try {
      const res = await api.get(`/tasks/${task.id}`);
      setSelectedTask(unwrapPayload<TaskItem>(res.data));
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.taskDetailUnavailable'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotLoadTask'),
      });
    }
  };

  const addComment = async (): Promise<void> => {
    if (!selectedTask) return;
    const values = await dialog.prompt({
      title: t(locale, 'cde.addTaskComment'),
      submitLabel: t(locale, 'cde.comment'),
      fields: [{ name: 'comment', label: t(locale, 'cde.comment'), type: 'textarea', required: true }],
    });
    if (!values?.comment) return;
    try {
      await api.post(`/tasks/${selectedTask.id}/comments`, { comment: values.comment });
      const detail = await api.get(`/tasks/${selectedTask.id}`);
      setSelectedTask(unwrapPayload<TaskItem>(detail.data));
      showToast({ tone: 'success', title: t(locale, 'transmittal.commentAdded') });
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.commentFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotAddComment'),
      });
    }
  };

  const openDocumentLink = async (link: WorkspaceDocumentLink): Promise<void> => {
    try {
      const response = await api.get(`/files/${link.fileId}/preview/open-tab-url`, {
        params: { workspaceId: link.workspaceId, ...(link.fileVersionId ? { versionId: link.fileVersionId } : {}) },
      });
      const payload = unwrapPayload<{ openUrl?: string; previewUrl?: string }>(response.data);
      const url = payload.openUrl ?? payload.previewUrl;
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.previewFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotOpenDocument'),
      });
    }
  };

  const downloadDocumentLink = async (link: WorkspaceDocumentLink): Promise<void> => {
    try {
      const response = await api.get(`/files/${link.fileId}/download-url`, {
        params: { workspaceId: link.workspaceId, ...(link.fileVersionId ? { versionId: link.fileVersionId } : {}) },
      });
      const payload = unwrapPayload<{ downloadUrl?: string }>(response.data);
      if (payload.downloadUrl) window.open(payload.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.documentDownloadFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotDownloadDocument'),
      });
    }
  };

  const attachDocumentToTask = async (): Promise<void> => {
    if (!selectedTask || !workspaceId) return;
    const fileOptions = await loadWorkspaceFileOptions();
    if (fileOptions.length === 0) {
      showToast({ tone: 'info', title: t(locale, 'cde.noCleanDocumentsAvailable') });
      return;
    }
    const values = await dialog.prompt({
      title: t(locale, 'cde.attachWorkspaceDocument'),
      description: selectedTask.title,
      submitLabel: t(locale, 'cde.attach'),
      fields: [
        {
          name: 'fileId',
          label: t(locale, 'cde.document'),
          type: 'select',
          options: fileOptions.map((file) => ({ value: file.id, label: fileOptionLabel(file) })),
        },
        {
          name: 'linkType',
          label: t(locale, 'cde.linkType'),
          type: 'select',
          defaultValue: 'reference',
          options: [
            { value: 'reference', label: t(locale, 'cde.reference') },
            { value: 'supporting', label: t(locale, 'cde.supporting') },
            { value: 'evidence', label: t(locale, 'cde.evidence') },
            { value: 'output', label: t(locale, 'cde.output') },
          ],
        },
        { name: 'label', label: t(locale, 'cde.label') },
        {
          name: 'metadataJson',
          label: t(locale, 'cde.metadata'),
          type: 'textarea',
          placeholder: '{"discipline":"QA","package":"A-01"}',
        },
      ],
    });
    if (!values?.fileId) return;
    try {
      await api.post(`/tasks/${selectedTask.id}/document-links`, {
        fileId: values.fileId,
        linkType: values.linkType || 'reference',
        label: values.label || undefined,
        metadataJson: parseMetadataInput(values.metadataJson),
      });
      const detail = await api.get(`/tasks/${selectedTask.id}`);
      setSelectedTask(unwrapPayload<TaskItem>(detail.data));
      showToast({ tone: 'success', title: t(locale, 'cde.documentAttached') });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.attachDocumentFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotAttachDocument'),
      });
    }
  };

  const deleteTaskDocumentLink = async (link: WorkspaceDocumentLink): Promise<void> => {
    if (!selectedTask) return;
    const confirmed = await dialog.confirm({
      title: t(locale, 'cde.removeDocumentLink'),
      description: documentLinkTitle(link),
      confirmLabel: t(locale, 'permissions.removeEntry'),
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(`/tasks/${selectedTask.id}/document-links/${link.id}`);
      const detail = await api.get(`/tasks/${selectedTask.id}`);
      setSelectedTask(unwrapPayload<TaskItem>(detail.data));
      showToast({ tone: 'success', title: t(locale, 'cde.documentLinkRemoved') });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.removeDocumentFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotRemoveDocumentLink'),
      });
    }
  };

  const runApprovalTaskAction = async (
    task: TaskItem,
    action: ApprovalTaskAction,
  ): Promise<void> => {
    const fallbackStatus =
      action === 'approve' ? 'done' : action === 'reject' ? 'rejected' : 'needs_changes';
    if (!task.relatedWorkflowInstanceId) {
      await updateTaskStatus(task, fallbackStatus);
      return;
    }

    let comment: string | undefined;
    if (action !== 'approve') {
      const values = await dialog.prompt({
        title: action === 'reject' ? t(locale, 'cde.rejectApproval') : t(locale, 'cde.requestChanges'),
        description: task.title,
        submitLabel: action === 'reject' ? t(locale, 'transmittal.reject') : t(locale, 'cde.requestChanges'),
        fields: [
          {
            name: 'comment',
            label: action === 'reject' ? t(locale, 'transmittal.rejectionReason') : t(locale, 'cde.changeRequest'),
            type: 'textarea',
            required: true,
          },
        ],
      });
      if (!values?.comment) return;
      comment = values.comment.trim();
    }

    try {
      await api.post(
        `/workflow-instances/${task.relatedWorkflowInstanceId}/${action}`,
        comment ? { comment } : {},
      );
      showToast({
        tone: 'success',
        title: t(locale, 'cde.approvalUpdated'),
        message: action === 'approve' ? t(locale, 'transmittal.statusApproved') : humanize(action),
      });
      await load();
      await refreshSelectedTask(task.id);
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.approvalActionFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotUpdateApproval'),
      });
    }
  };

  if (!workspaceId)
    return (
      <EmptyState title={t(locale, 'transmittal.noWorkspaceSelected')} message={t(locale, 'cde.selectAWorkspaceToViewTaskData')} />
    );

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const visibleTasks = tasks.filter((task) => {
    if (!matchesTaskSearch(task, normalizedSearch)) return false;
    if (mode === 'approval-inbox' && approvalFilter === 'actionable') {
      return ['waiting_approval', 'overdue'].includes(task.status);
    }
    return true;
  });
  const selectedBoard = boards.find((board) => board.id === selectedBoardId) ?? boards[0] ?? null;
  const boardColumns = selectedBoard?.columns?.length
    ? [...selectedBoard.columns]
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((column) => ({ status: column.mappedStatus, label: column.name }))
    : KANBAN_COLUMNS.map(column => ({ status: column.status, label: t(locale, column.labelKey) }));
  const openCount = visibleTasks.filter(
    (task) => !['done', 'rejected', 'cancelled'].includes(task.status),
  ).length;
  const overdueCount = visibleTasks.filter(isTaskOverdue).length;
  const dueTodayCount = visibleTasks.filter(isTaskDueToday).length;
  const highPriorityCount = visibleTasks.filter((task) =>
    ['high', 'urgent'].includes(task.priority),
  ).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <PanelToolbar
        title={
          mode === 'approval-inbox'
            ? t(locale, 'nav.approvalInbox')
            : mode === 'kanban'
              ? t(locale, 'cde.kanbanBoard')
              : t(locale, 'nav.myTasks')
        }
        loading={loading}
        onRefresh={load}
        primaryLabel={mode === 'approval-inbox' ? undefined : t(locale, 'cde.createTask')}
        onPrimary={mode === 'approval-inbox' ? undefined : createTask}
      />
      <TaskControlBar
        mode={mode}
        boards={boards}
        selectedBoardId={selectedBoard?.id ?? selectedBoardId}
        onSelectedBoardIdChange={setSelectedBoardId}
        taskScope={taskScope}
        onTaskScopeChange={setTaskScope}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        priorityFilter={priorityFilter}
        onPriorityFilterChange={setPriorityFilter}
        approvalFilter={approvalFilter}
        onApprovalFilterChange={setApprovalFilter}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        onCreateBoard={createBoard}
      />
      <TaskSummaryBar
        total={visibleTasks.length}
        open={openCount}
        overdue={overdueCount}
        dueToday={dueTodayCount}
        highPriority={highPriorityCount}
      />
      {error && <ErrorBanner message={error} />}
      {mode === 'kanban' ? (
        <div className="grid min-h-0 flex-1 gap-3 overflow-auto p-4 lg:grid-cols-3 2xl:grid-cols-6">
          {boardColumns.map((column) => (
            <section
              key={column.status}
              className={clsx(
                'min-h-80 rounded-lg border border-slate-200 bg-slate-50 p-3 transition-colors',
                dragOverStatus === column.status && 'border-sky-300 bg-sky-50',
              )}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOverStatus(column.status);
              }}
              onDragLeave={() =>
                setDragOverStatus((current) => (current === column.status ? null : current))
              }
              onDrop={(event) => {
                event.preventDefault();
                const taskId = event.dataTransfer.getData('text/task-id') || draggingTaskId;
                const task = tasks.find((item) => item.id === taskId);
                if (task && task.status !== column.status) {
                  void moveTask(task, column.status);
                } else {
                  setDraggingTaskId(null);
                  setDragOverStatus(null);
                }
              }}
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-800">{column.label}</h3>
                <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-500 ring-1 ring-slate-200">
                  {visibleTasks.filter((task) => task.status === column.status).length}
                </span>
              </div>
              <div className="min-h-48 space-y-2">
                {visibleTasks
                  .filter((task) => task.status === column.status)
                  .map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      locale={locale}
                      timeZone={timeZone}
                      onOpen={openTask}
                      onStatus={updateTaskStatus}
                      onApprovalAction={runApprovalTaskAction}
                      compact
                      draggable
                      dragging={draggingTaskId === task.id}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/task-id', task.id);
                        setDraggingTaskId(task.id);
                      }}
                      onDragEnd={() => {
                        setDraggingTaskId(null);
                        setDragOverStatus(null);
                      }}
                    />
                  ))}
                {visibleTasks.filter((task) => task.status === column.status).length === 0 && (
                  <div className="rounded-lg border border-dashed border-slate-200 bg-white/70 px-3 py-6 text-center text-xs font-medium text-slate-400">
                    {t(locale, 'cde.dropTasksHere')}
                  </div>
                )}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[1fr_360px]">
          <div className="overflow-auto p-4">
            <div className="space-y-3">
              {visibleTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  locale={locale}
                  timeZone={timeZone}
                  onOpen={openTask}
                  onStatus={updateTaskStatus}
                  onApprovalAction={runApprovalTaskAction}
                  approvalActions={mode === 'approval-inbox'}
                />
              ))}
              {visibleTasks.length === 0 && (
                <EmptyState
                  title={t(locale, 'cde.noTasksFound')}
                  message={t(locale, 'cde.tasksAssignedToThisViewWillAppearHere')}
                />
              )}
            </div>
          </div>
          <TaskDetailPanel
            task={selectedTask}
            boards={boards}
            locale={locale}
            timeZone={timeZone}
            onComment={addComment}
            onAttachDocument={attachDocumentToTask}
            onOpenDocument={openDocumentLink}
            onDownloadDocument={downloadDocumentLink}
            onDeleteDocument={deleteTaskDocumentLink}
          />
        </div>
      )}
    </div>
  );
}

function TaskControlBar({
  mode,
  boards,
  selectedBoardId,
  onSelectedBoardIdChange,
  taskScope,
  onTaskScopeChange,
  statusFilter,
  onStatusFilterChange,
  priorityFilter,
  onPriorityFilterChange,
  approvalFilter,
  onApprovalFilterChange,
  searchQuery,
  onSearchQueryChange,
  onCreateBoard,
}: {
  mode: TaskMode;
  boards: TaskBoard[];
  selectedBoardId: string;
  onSelectedBoardIdChange: (value: string) => void;
  taskScope: TaskScope;
  onTaskScopeChange: (value: TaskScope) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  priorityFilter: string;
  onPriorityFilterChange: (value: string) => void;
  approvalFilter: string;
  onApprovalFilterChange: (value: string) => void;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  onCreateBoard: () => void | Promise<void>;
}): JSX.Element {
  const { locale } = useI18n();
  return (
    <div className="border-b border-slate-100 bg-white px-4 py-3">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <label className="relative block min-w-0 flex-1">
          <SearchIcon
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            value={searchQuery}
            onChange={(event) => onSearchQueryChange(event.currentTarget.value)}
            className="dms-focus h-10 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400"
            placeholder={t(locale, 'cde.searchTasksAssigneesStatus')}
            aria-label={t(locale, 'cde.taskSearch')}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          {mode === 'my-tasks' && (
            <select
              value={taskScope}
              onChange={(event) => onTaskScopeChange(event.currentTarget.value as TaskScope)}
              className="dms-focus h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700"
              aria-label={t(locale, 'cde.taskScope')}
            >
              {TASK_SCOPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {optionLabel(option, locale)}
                </option>
              ))}
            </select>
          )}
          {mode === 'kanban' && (
            <>
              <select
                value={selectedBoardId}
                onChange={(event) => onSelectedBoardIdChange(event.currentTarget.value)}
                className="dms-focus h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700"
                aria-label={t(locale, 'cde.kanbanBoard')}
              >
                {boards.length > 0 ? (
                  boards.map((board) => (
                    <option key={board.id} value={board.id}>
                      {board.name}
                    </option>
                  ))
                ) : (
                  <option value="">{t(locale, 'cde.defaultBoard')}</option>
                )}
              </select>
              <button
                type="button"
                className="dms-button-secondary h-10 px-3 text-xs"
                onClick={() => onCreateBoard()}
              >
                <PlusIcon size={13} />
                {t(locale, 'cde.board')}
              </button>
            </>
          )}
          {mode === 'approval-inbox' ? (
            <select
              value={approvalFilter}
              onChange={(event) => onApprovalFilterChange(event.currentTarget.value)}
              className="dms-focus h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700"
              aria-label={t(locale, 'cde.approvalFilter')}
            >
              {APPROVAL_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {optionLabel(option, locale)}
                </option>
              ))}
            </select>
          ) : (
            <select
              value={statusFilter}
              onChange={(event) => onStatusFilterChange(event.currentTarget.value)}
              className="dms-focus h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700"
              aria-label={t(locale, 'cde.taskStatusFilter')}
            >
              {TASK_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {optionLabel(option, locale)}
                </option>
              ))}
            </select>
          )}
          <select
            value={priorityFilter}
            onChange={(event) => onPriorityFilterChange(event.currentTarget.value)}
            className="dms-focus h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700"
            aria-label={t(locale, 'cde.taskPriorityFilter')}
          >
            {PRIORITY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {optionLabel(option, locale)}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

function TaskSummaryBar({
  total,
  open,
  overdue,
  dueToday,
  highPriority,
}: {
  total: number;
  open: number;
  overdue: number;
  dueToday: number;
  highPriority: number;
}): JSX.Element {
  const { locale } = useI18n();
  return (
    <div className="grid gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3 sm:grid-cols-2 xl:grid-cols-5">
      <SummaryPill label={t(locale, 'cde.visible')} value={total} />
      <SummaryPill label={t(locale, 'viewer.open')} value={open} />
      <SummaryPill label={t(locale, 'transmittal.statusOverdue')} value={overdue} tone={overdue > 0 ? 'danger' : 'neutral'} />
      <SummaryPill label={t(locale, 'cde.dueToday')} value={dueToday} tone={dueToday > 0 ? 'warning' : 'neutral'} />
      <SummaryPill
        label={t(locale, 'cde.highPriority')}
        value={highPriority}
        tone={highPriority > 0 ? 'warning' : 'neutral'}
      />
    </div>
  );
}

function SummaryPill({
  label,
  value,
  tone = 'neutral',
}: {
  label: string;
  value: number;
  tone?: 'neutral' | 'warning' | 'danger';
}): JSX.Element {
  return (
    <div
      className={clsx(
        'flex items-center justify-between rounded-md border bg-white px-3 py-2 text-sm',
        tone === 'neutral' && 'border-slate-200',
        tone === 'warning' && 'border-amber-200 bg-amber-50',
        tone === 'danger' && 'border-red-200 bg-red-50',
      )}
    >
      <span className="font-medium text-slate-600">{label}</span>
      <span className="font-semibold text-slate-950">{value}</span>
    </div>
  );
}

function TaskCard({
  task,
  locale,
  timeZone,
  onOpen,
  onStatus,
  onApprovalAction,
  compact = false,
  approvalActions = false,
  draggable = false,
  dragging = false,
  onDragStart,
  onDragEnd,
}: {
  task: TaskItem;
  locale: SupportedLocale;
  timeZone: string;
  onOpen: (task: TaskItem) => void;
  onStatus: (task: TaskItem, status: string) => void;
  onApprovalAction?: (task: TaskItem, action: ApprovalTaskAction) => void;
  compact?: boolean;
  approvalActions?: boolean;
  draggable?: boolean;
  dragging?: boolean;
  onDragStart?: (event: React.DragEvent<HTMLElement>) => void;
  onDragEnd?: () => void;
}): JSX.Element {
  const canStart = !['in_progress', 'done', 'rejected', 'cancelled'].includes(task.status);
  const canComplete = !['done', 'rejected', 'cancelled'].includes(task.status);
  const moveAnnounceRef = useRef<HTMLDivElement>(null);
  const [showMoveMenu, setShowMoveMenu] = useState(false);

  const announceMove = useCallback((status: string) => {
    const label = cdeValueLabel(locale, status);
    if (moveAnnounceRef.current) {
      moveAnnounceRef.current.textContent = t(locale, 'cde.movedTo0', label);
    }
  }, [locale]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (!draggable) return;
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        setShowMoveMenu((prev) => !prev);
        return;
      }
      if (event.key === 'Escape') {
        setShowMoveMenu(false);
        return;
      }
    },
    [draggable],
  );

  const handleMove = useCallback(
    (status: string) => {
      onStatus(task, status);
      announceMove(status);
      setShowMoveMenu(false);
    },
    [task, onStatus, announceMove],
  );

  return (
    <article
      className={clsx(
        'rounded-lg border border-slate-200 bg-white p-3 shadow-sm transition-colors hover:border-slate-300',
        draggable && 'cursor-grab active:cursor-grabbing',
        dragging && 'opacity-60 ring-2 ring-sky-200',
      )}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onKeyDown={handleKeyDown}
      aria-grabbed={dragging}
      role="group"
      aria-label={`${task.title}, ${cdeValueLabel(locale, task.status)}`}
      tabIndex={draggable ? 0 : undefined}
    >
      <button
        type="button"
        className="block w-full cursor-pointer text-left"
        onClick={() => onOpen(task)}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className={clsx('font-semibold text-slate-950', compact ? 'text-sm' : 'text-base')}>
              {task.title}
            </p>
            {!compact && (
              <p className="mt-1 line-clamp-2 text-sm text-slate-500">
                {task.description || t(locale, 'cde.noDescription')}
              </p>
            )}
          </div>
          <StatusBadge value={task.status} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-slate-50 px-2 py-0.5 font-medium text-slate-600 ring-1 ring-slate-200">
            {humanize(task.taskType)}
          </span>
          <PriorityBadge value={task.priority} />
          <DueBadge task={task} locale={locale} timeZone={timeZone} />
          <span className="rounded-full bg-slate-50 px-2 py-0.5 font-medium text-slate-600 ring-1 ring-slate-200">
            {task.assigneeName ?? t(locale, 'cde.unassigned')}
          </span>
          {(task.commentCount ?? 0) > 0 && (
            <span className="rounded-full bg-slate-50 px-2 py-0.5 font-medium text-slate-600 ring-1 ring-slate-200">
              {task.commentCount} {t(locale, 'transmittal.comments')}
            </span>
          )}
          {(task.attachmentCount ?? 0) > 0 && (
            <span className="rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-700 ring-1 ring-sky-100">
              {task.attachmentCount} {t(locale, 'transmittal.documents')}
            </span>
          )}
        </div>
        <TaskDocumentSummary task={task} />
      </button>
      {showMoveMenu && draggable && (
        <div className="mt-2 border-t border-slate-100 pt-2" role="listbox" aria-label={t(locale, 'cde.moveToColumn')}>
          <p className="mb-1 text-xs font-semibold text-slate-500">{t(locale, 'cde.moveTo')}</p>
          <div className="flex flex-wrap gap-1">
            {KANBAN_COLUMNS.filter((c) => c.status !== task.status).map((column) => (
              <button
                key={column.status}
                type="button"
                className="dms-link-button text-xs"
                onClick={() => handleMove(column.status)}
                role="option"
                aria-selected={false}
              >
                {t(locale, column.labelKey)}
              </button>
            ))}
          </div>
        </div>
      )}
      <div
        ref={moveAnnounceRef}
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      />
      {approvalActions ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="dms-button-primary h-8 text-xs"
            onClick={() => {
              if (onApprovalAction) onApprovalAction(task, 'approve');
              else onStatus(task, 'done');
            }}
          >
            <CheckIcon size={13} />
            {t(locale, 'transmittal.approve')}
          </button>
          <button
            type="button"
            className="dms-button-secondary h-8 text-xs"
            onClick={() => {
              if (onApprovalAction) onApprovalAction(task, 'request-changes');
              else onStatus(task, 'needs_changes');
            }}
          >
            {t(locale, 'cde.requestChanges')}
          </button>
          <button
            type="button"
            className="dms-focus cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
            onClick={() => {
              if (onApprovalAction) onApprovalAction(task, 'reject');
              else onStatus(task, 'rejected');
            }}
          >
            <XIcon size={13} />
            {t(locale, 'transmittal.reject')}
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {canStart && (
            <button
              type="button"
              className="dms-link-button text-xs"
              onClick={() => onStatus(task, 'in_progress')}
            >
              {t(locale, 'cde.start')}
            </button>
          )}
          {canComplete && (
            <button
              type="button"
              className="dms-link-button text-xs"
              onClick={() => onStatus(task, 'done')}
            >
              {t(locale, 'cde.markDone')}
            </button>
          )}
        </div>
      )}
    </article>
  );
}

function PriorityBadge({ value }: { value: string }): JSX.Element {
  return (
    <span className={clsx('rounded-full px-2 py-0.5 font-semibold ring-1', priorityTone(value))}>
      {humanize(value)}
    </span>
  );
}

function DueBadge({
  task,
  locale,
  timeZone,
}: {
  task: TaskItem;
  locale: SupportedLocale;
  timeZone: string;
}): JSX.Element {
  return (
    <span
      className={clsx(
        'rounded-full px-2 py-0.5 font-medium ring-1',
        isTaskOverdue(task) && 'bg-red-50 text-red-700 ring-red-100',
        !isTaskOverdue(task) && isTaskDueToday(task) && 'bg-amber-50 text-amber-700 ring-amber-100',
        !isTaskOverdue(task) &&
          !isTaskDueToday(task) &&
          'bg-slate-50 text-slate-600 ring-slate-200',
      )}
    >
      {formatDate(task.dueDate, locale, timeZone)}
    </span>
  );
}

function TaskDocumentSummary({ task }: { task: TaskItem }): JSX.Element | null {
  const { locale } = useI18n();
  const document = primaryTaskDocument(task);
  if (!document) return null;

  return (
    <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-slate-700">{t(locale, 'cde.document')}</span>
        <span className="min-w-0 truncate font-medium text-slate-800">{document.name}</span>
        <span className="rounded-full bg-white px-2 py-0.5 font-semibold text-sky-700 ring-1 ring-sky-100">
          {document.version}
        </span>
        <span className={clsx('rounded-full px-2 py-0.5 font-semibold ring-1', statusTone(document.status))}>
          {humanize(document.status)}
        </span>
      </div>
      <p className="mt-1 truncate text-slate-500">
        {document.type} - {document.size}
        {document.extraCount > 0 ? t(locale, 'cde.moreLinkedCount', document.extraCount) : ''}
      </p>
    </div>
  );
}

function DocumentLinksList({
  links,
  onOpen,
  onDownload,
  onDelete,
}: {
  links: WorkspaceDocumentLink[];
  onOpen: (link: WorkspaceDocumentLink) => void;
  onDownload: (link: WorkspaceDocumentLink) => void;
  onDelete?: (link: WorkspaceDocumentLink) => void;
}): JSX.Element {
  const { locale } = useI18n();
  if (links.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-200 bg-white p-3 text-sm text-slate-500">
        {t(locale, 'cde.noLinkedDocuments')}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {links.map((link) => {
        const chips = [
          ...metadataChips(link.metadataJson, 2),
          ...metadataChips(link.file?.customMetadata, 2),
        ].slice(0, 4);
        return (
          <div key={link.id} className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-semibold text-slate-800">
                    {documentLinkTitle(link)}
                  </p>
                  <span className="rounded-full bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
                    {humanize(link.linkType)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {documentLinkVersion(link)} - {link.file?.mimeType ?? 'document'} -{' '}
                  {formatBytes(link.file?.sizeBytes)}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  className="dms-icon-button"
                  aria-label={t(locale, 'cde.openLinkedDocument')}
                  onClick={() => onOpen(link)}
                >
                  <SearchIcon size={14} />
                </button>
                <button
                  type="button"
                  className="dms-icon-button"
                  aria-label={t(locale, 'cde.downloadLinkedDocument')}
                  onClick={() => onDownload(link)}
                >
                  <DownloadIcon size={14} />
                </button>
                {onDelete && (
                  <button
                    type="button"
                    className="dms-icon-button text-red-600"
                    aria-label={t(locale, 'cde.removeLinkedDocument')}
                    onClick={() => onDelete(link)}
                  >
                    <XIcon size={14} />
                  </button>
                )}
              </div>
            </div>
            {chips.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {chips.map((chip) => (
                  <span
                    key={chip}
                    className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 ring-1 ring-sky-100"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function TaskDetailPanel({
  task,
  boards,
  locale,
  timeZone,
  onComment,
  onAttachDocument,
  onOpenDocument,
  onDownloadDocument,
  onDeleteDocument,
}: {
  task: TaskItem | null;
  boards: TaskBoard[];
  locale: SupportedLocale;
  timeZone: string;
  onComment: () => void;
  onAttachDocument: () => void;
  onOpenDocument: (link: WorkspaceDocumentLink) => void;
  onDownloadDocument: (link: WorkspaceDocumentLink) => void;
  onDeleteDocument: (link: WorkspaceDocumentLink) => void;
}): JSX.Element {
  if (!task) {
    return (
      <aside className="hidden border-l border-slate-100 bg-slate-50 p-4 lg:block">
        <EmptyState
          title={t(locale, 'cde.noTaskSelected')}
          message={t(locale, 'cde.openATaskToInspectCommentsActivityAndRelatedDocumentLinks')}
        />
      </aside>
    );
  }
  const approvalDocument = primaryTaskDocument(task);
  return (
    <aside className="overflow-auto border-l border-slate-100 bg-slate-50 p-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-950">{task.title}</h3>
            <p className="mt-1 text-sm text-slate-500">{task.description || t(locale, 'cde.noDescription')}</p>
          </div>
          <StatusBadge value={task.status} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <Metric label={t(locale, 'cde.assignee')} value={task.assigneeName ?? t(locale, 'cde.unassigned')} />
          <Metric label={t(locale, 'cde.reporter')} value={task.reporterName ?? t(locale, 'cde.unknown')} />
          <Metric label={t(locale, 'cde.due')} value={formatDate(task.dueDate, locale, timeZone)} />
          <Metric label={t(locale, 'transmittal.priority')} value={humanize(task.priority)} />
          <Metric
            label={t(locale, 'cde.board')}
            value={boards.find((board) => board.id === task.boardId)?.name ?? t(locale, 'cde.noBoard')}
          />
          <Metric
            label={t(locale, 'transmittal.comments')}
            value={String(task.commentCount ?? task.comments?.length ?? 0)}
          />
        </dl>
        {task.relatedWorkflowInstanceId && (
          <div className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">{t(locale, 'transmittal.workflow')}</span>{' '}
            {task.relatedWorkflowInstanceId}
          </div>
        )}
        {approvalDocument && (
          <div className="mt-4 rounded-lg border border-sky-100 bg-sky-50 px-3 py-2">
            <p className="text-xs font-semibold uppercase text-sky-700">{t(locale, 'cde.reviewDocument')}</p>
            <p className="mt-1 truncate text-sm font-semibold text-slate-900">
              {approvalDocument.name}
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <Metric label={t(locale, 'files.version')} value={approvalDocument.version} />
              <Metric label={t(locale, 'cde.versionStatus')} value={humanize(approvalDocument.status)} />
              <Metric label={t(locale, 'transmittal.type')} value={approvalDocument.type} />
              <Metric label={t(locale, 'files.size')} value={approvalDocument.size} />
            </dl>
          </div>
        )}
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <button type="button" className="dms-button-secondary w-full" onClick={onComment}>
            {t(locale, 'cde.addComment')}
          </button>
          <button type="button" className="dms-button-secondary w-full" onClick={onAttachDocument}>
            <PlusIcon size={14} />
            {t(locale, 'cde.attachDocument')}
          </button>
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {t(locale, 'cde.linkedDocuments')}
        </h4>
        <DocumentLinksList
          links={task.documentLinks ?? []}
          onOpen={onOpenDocument}
          onDownload={onDownloadDocument}
          onDelete={onDeleteDocument}
        />
      </div>
      <div className="mt-4 space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'transmittal.comments')}</h4>
        {(task.comments ?? []).map((comment) => (
          <div key={comment.id} className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="text-sm text-slate-700">{comment.comment}</p>
            <p className="mt-1 text-xs text-slate-400">
              {formatDateTime(comment.createdAt, locale, timeZone)}
            </p>
          </div>
        ))}
        {(task.comments ?? []).length === 0 && (
          <p className="rounded-lg border border-dashed border-slate-200 bg-white p-3 text-sm text-slate-500">
            {t(locale, 'cde.noCommentsYet')}
          </p>
        )}
      </div>
      <div className="mt-4 space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(locale, 'cde.activity')}</h4>
        {((task.activities ?? []) as Record<string, unknown>[])
          .slice(-8)
          .reverse()
          .map((activity, index) => (
            <div
              key={recordValue(activity, 'id') || `${task.id}-activity-${index}`}
              className="rounded-lg border border-slate-200 bg-white p-3"
            >
              <p className="text-sm font-medium text-slate-700">
                {humanize(recordValue(activity, 'action'))}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {formatDate(recordValue(activity, 'createdAt'), locale, timeZone)}
              </p>
            </div>
          ))}
        {(task.activities ?? []).length === 0 && (
          <p className="rounded-lg border border-dashed border-slate-200 bg-white p-3 text-sm text-slate-500">
            {t(locale, 'cde.noActivityRecorded')}
          </p>
        )}
      </div>
    </aside>
  );
}

function WorkflowControlBar({
  statusFilter,
  onStatusFilterChange,
}: {
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
}): JSX.Element {
  const { locale } = useI18n();
  return (
    <div className="flex flex-col gap-3 border-b border-slate-100 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-sm font-semibold text-slate-950">{t(locale, 'cde.workflowQueue')}</p>
      </div>
      <select
        value={statusFilter}
        onChange={(event) => onStatusFilterChange(event.currentTarget.value)}
        className="dms-focus h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700"
        aria-label={t(locale, 'cde.workflowStatusFilter')}
      >
        {WORKFLOW_STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {optionLabel(option, locale)}
          </option>
        ))}
      </select>
    </div>
  );
}

export function WorkflowWorkspacePanel({ workspaceId, locale, timeZone }: PanelProps): JSX.Element {
  const dialog = useDialog();
  const { showToast } = useToast();
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [instances, setInstances] = useState<WorkflowInstance[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [templateName, setTemplateName] = useState('');
  const [templateDescription, setTemplateDescription] = useState('');
  const [templateDocumentType, setTemplateDocumentType] = useState('');
  const [templateActive, setTemplateActive] = useState(true);
  const [draftSteps, setDraftSteps] = useState<WorkflowStepDraft[]>([]);
  const [workflowStatusFilter, setWorkflowStatusFilter] = useState('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const memberOptions = useMemo(
    () =>
      members.map((member) => ({
        value: member.userId,
        label: member.user?.name
          ? `${member.user.name} (${member.user.email})`
          : (member.user?.email ?? member.userId),
      })),
    [members],
  );

  const loadWorkflowFileOptions = useCallback(async (): Promise<FileItem[]> => {
    if (!workspaceId) return [];
    const response = await api.get('/search', {
      params: { workspaceId, limit: 100 },
    });
    return unwrapListPayload<FileItem>(response.data);
  }, [workspaceId]);

  const createBlankStep = useCallback(
    (stepOrder: number, assigneeValue = ''): WorkflowStepDraft => ({
      localId: crypto.randomUUID(),
      stepOrder,
      name: stepOrder === 1 ? t(locale, 'cde.approval') : t(locale, 'cde.approval0', stepOrder),
      description: '',
      approvalMode: 'single',
      assigneeType: 'user',
      assigneeValue,
      deadlineHours: '24',
      allowReject: true,
      allowRequestChanges: true,
      allowDelegate: false,
    }),
    [locale],
  );

  const load = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    setError(null);
    try {
      const instanceParams: Record<string, string> = { workspaceId, limit: '500' };
      if (workflowStatusFilter !== 'all') instanceParams.status = workflowStatusFilter;
      const [templatesRes, instancesRes, membersRes] = await Promise.all([
        api.get('/workflow-templates', { params: { workspaceId } }),
        api.get('/workflow-instances', { params: instanceParams }),
        api.get(`/workspaces/${workspaceId}/members`),
      ]);
      setTemplates(unwrapListPayload<WorkflowTemplate>(templatesRes.data));
      setInstances(unwrapListPayload<WorkflowInstance>(instancesRes.data));
      setMembers(unwrapPayload<WorkspaceMember[]>(membersRes.data));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, 'cde.workflowDataIsUnavailable'));
    } finally {
      setLoading(false);
    }
  }, [workflowStatusFilter, workspaceId, locale]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);
  useRealtimeReload(workspaceId, load, WORKFLOW_REALTIME_EVENTS);

  const resetBuilder = useCallback(
    (template?: WorkflowTemplate): void => {
      setEditingTemplateId(template?.id ?? null);
      setTemplateName(template?.name ?? '');
      setTemplateDescription(template?.description ?? '');
      setTemplateDocumentType(template?.documentType ?? '');
      setTemplateActive(template?.isActive ?? true);
      setDraftSteps(
        template?.steps?.length
          ? template.steps.map((step, index) => ({
              localId: step.id || crypto.randomUUID(),
              stepOrder: index + 1,
              name: step.name,
              description: step.description ?? '',
              approvalMode: step.approvalMode ?? 'single',
              assigneeType: step.assigneeType,
              assigneeValue: step.assigneeValue,
              deadlineHours: String(step.deadlineHours ?? 24),
              allowReject: step.allowReject ?? true,
              allowRequestChanges: step.allowRequestChanges ?? true,
              allowDelegate: step.allowDelegate ?? false,
            }))
          : [createBlankStep(1, memberOptions[0]?.value ?? '')],
      );
      setBuilderOpen(true);
    },
    [createBlankStep, memberOptions],
  );

  const updateDraftStep = (localId: string, patch: Partial<WorkflowStepDraft>): void => {
    setDraftSteps((current) =>
      current.map((step) => (step.localId === localId ? { ...step, ...patch } : step)),
    );
  };

  const reorderDraftStep = (localId: string, direction: -1 | 1): void => {
    setDraftSteps((current) => {
      const index = current.findIndex((step) => step.localId === localId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next.map((step, stepIndex) => ({ ...step, stepOrder: stepIndex + 1 }));
    });
  };

  const removeDraftStep = (localId: string): void => {
    setDraftSteps((current) =>
      current
        .filter((step) => step.localId !== localId)
        .map((step, index) => ({ ...step, stepOrder: index + 1 })),
    );
  };

  const saveTemplate = async (): Promise<void> => {
    if (!workspaceId) return;
    const name = templateName.trim();
    const validSteps = draftSteps.filter((step) => step.name.trim() && step.assigneeValue.trim());
    if (!name || validSteps.length === 0) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.templateIncomplete'),
        message: t(locale, 'cde.nameAndAtLeastOneAssignedStepAreRequired'),
      });
      return;
    }
    const payload = {
      workspaceId,
      name,
      description: templateDescription.trim(),
      documentType: templateDocumentType.trim() || undefined,
      isActive: templateActive,
      steps: validSteps.map((step, index) => ({
        stepOrder: index + 1,
        name: step.name.trim(),
        description: step.description.trim(),
        approvalMode: step.approvalMode,
        assigneeType: step.assigneeType,
        assigneeValue: step.assigneeValue.trim(),
        deadlineHours: Math.max(1, Number(step.deadlineHours || 24)),
        allowReject: step.allowReject,
        allowRequestChanges: step.allowRequestChanges,
        allowDelegate: step.allowDelegate,
      })),
    };
    try {
      if (editingTemplateId) {
        await api.put(`/workflow-templates/${editingTemplateId}`, payload);
      } else {
        await api.post('/workflow-templates', payload);
      }
      showToast({
        tone: 'success',
        title: editingTemplateId ? t(locale, 'cde.workflowTemplateSaved') : t(locale, 'cde.workflowTemplateCreated'),
      });
      setBuilderOpen(false);
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.templateSaveFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotSaveTemplate'),
      });
    }
  };

  const deleteTemplate = async (template: WorkflowTemplate): Promise<void> => {
    const confirmed = await dialog.confirm({
      title: t(locale, 'cde.deleteWorkflowTemplate'),
      description: template.name,
      confirmLabel: t(locale, 'transmittal.delete'),
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(`/workflow-templates/${template.id}`);
      showToast({ tone: 'success', title: t(locale, 'cde.workflowTemplateDeleted') });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.templateDeleteFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotDeleteTemplate'),
      });
    }
  };

  const toggleTemplate = async (template: WorkflowTemplate): Promise<void> => {
    try {
      await api.put(`/workflow-templates/${template.id}`, { isActive: !template.isActive });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.templateUpdateFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotUpdateTemplate'),
      });
    }
  };

  const collectWorkflowComment = async (
    instance: WorkflowInstance,
    action: WorkflowAction,
  ): Promise<string | null | undefined> => {
    if (action === 'approve') return undefined;
    if (action === 'remind') {
      const confirmed = await dialog.confirm({
        title: t(locale, 'cde.sendWorkflowReminder'),
        description: instance.fileName ?? instance.fileId,
        confirmLabel: t(locale, 'cde.sendReminder'),
      });
      return confirmed ? undefined : null;
    }
    const requiresComment = ['reject', 'request-changes', 'cancel'].includes(action);
    const values = await dialog.prompt({
      title: t(locale, 'cde.workflowActionTitle', humanize(action, locale)),
      description: instance.fileName ?? instance.fileId,
      submitLabel:
        action === 'reject'
          ? t(locale, 'transmittal.reject')
          : action === 'cancel'
            ? t(locale, 'cde.cancelWorkflow')
            : action === 'resubmit'
              ? t(locale, 'cde.resubmit')
              : t(locale, 'cde.requestChanges'),
      fields: [
        {
          name: 'comment',
          label:
            action === 'request-changes'
              ? t(locale, 'cde.changeRequest')
              : action === 'resubmit'
                ? t(locale, 'cde.whatChanged')
                : t(locale, 'files.reason'),
          type: 'textarea',
          required: requiresComment,
        },
      ],
    });
    if (!values) return null;
    return values.comment.trim() || undefined;
  };

  const runAction = async (instance: WorkflowInstance, action: WorkflowAction): Promise<void> => {
    const comment = await collectWorkflowComment(instance, action);
    if (comment === null) return;
    try {
      await api.post(`/workflow-instances/${instance.id}/${action}`, comment ? { comment } : {});
      showToast({ tone: 'success', title: t(locale, 'cde.workflowUpdated'), message: humanize(action) });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.workflowActionFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotUpdateWorkflow'),
      });
    }
  };

  const runDelegate = async (instance: WorkflowInstance): Promise<void> => {
    const values = await dialog.prompt({
      title: t(locale, 'cde.delegateApproval'),
      description: instance.fileName ?? instance.fileId,
      submitLabel: t(locale, 'transmittal.delegate'),
      fields: [
        {
          name: 'assigneeId',
          label: t(locale, 'cde.newApprover'),
          type: 'select',
          options:
            memberOptions.length > 0
              ? memberOptions
              : [{ value: '', label: t(locale, 'transmittal.noMembersAvailable') }],
          required: true,
        },
        { name: 'comment', label: t(locale, 'files.reason'), type: 'textarea' },
      ],
    });
    if (!values?.assigneeId) return;
    try {
      await api.post(`/workflow-instances/${instance.id}/delegate`, {
        assigneeId: values.assigneeId,
        comment: values.comment?.trim() || undefined,
      });
      showToast({ tone: 'success', title: t(locale, 'cde.workflowDelegated') });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.workflowDelegationFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotDelegateWorkflow'),
      });
    }
  };

  const openWorkflowDocument = async (link: WorkspaceDocumentLink): Promise<void> => {
    try {
      const response = await api.get(`/files/${link.fileId}/preview/open-tab-url`, {
        params: { workspaceId: link.workspaceId, ...(link.fileVersionId ? { versionId: link.fileVersionId } : {}) },
      });
      const payload = unwrapPayload<{ openUrl?: string; previewUrl?: string }>(response.data);
      const url = payload.openUrl ?? payload.previewUrl;
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'transmittal.previewFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotOpenDocument'),
      });
    }
  };

  const downloadWorkflowDocument = async (link: WorkspaceDocumentLink): Promise<void> => {
    try {
      const response = await api.get(`/files/${link.fileId}/download-url`, {
        params: { workspaceId: link.workspaceId, ...(link.fileVersionId ? { versionId: link.fileVersionId } : {}) },
      });
      const payload = unwrapPayload<{ downloadUrl?: string }>(response.data);
      if (payload.downloadUrl) window.open(payload.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.documentDownloadFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotDownloadDocument'),
      });
    }
  };

  const attachWorkflowDocument = async (instance: WorkflowInstance): Promise<void> => {
    if (!workspaceId) return;
    const fileOptions = await loadWorkflowFileOptions();
    if (fileOptions.length === 0) {
      showToast({ tone: 'info', title: t(locale, 'cde.noCleanDocumentsAvailable') });
      return;
    }
    const values = await dialog.prompt({
      title: t(locale, 'cde.attachWorkflowDocument'),
      description: instance.fileName ?? instance.fileId,
      submitLabel: t(locale, 'cde.attach'),
      fields: [
        {
          name: 'fileId',
          label: t(locale, 'cde.document'),
          type: 'select',
          options: fileOptions.map((file) => ({ value: file.id, label: fileOptionLabel(file) })),
        },
        {
          name: 'linkType',
          label: t(locale, 'cde.linkType'),
          type: 'select',
          defaultValue: 'supporting',
          options: [
            { value: 'supporting', label: t(locale, 'cde.supporting') },
            { value: 'evidence', label: t(locale, 'cde.evidence') },
            { value: 'reference', label: t(locale, 'cde.reference') },
            { value: 'output', label: t(locale, 'cde.output') },
          ],
        },
        { name: 'label', label: t(locale, 'cde.label') },
        {
          name: 'metadataJson',
          label: t(locale, 'cde.metadata'),
          type: 'textarea',
          placeholder: '{"reviewGate":"legal","round":2}',
        },
      ],
    });
    if (!values?.fileId) return;
    try {
      await api.post(`/workflow-instances/${instance.id}/document-links`, {
        fileId: values.fileId,
        linkType: values.linkType || 'supporting',
        label: values.label || undefined,
        metadataJson: parseMetadataInput(values.metadataJson),
      });
      showToast({ tone: 'success', title: t(locale, 'cde.workflowDocumentAttached') });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.attachDocumentFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotAttachWorkflowDocument'),
      });
    }
  };

  const deleteWorkflowDocument = async (
    instance: WorkflowInstance,
    link: WorkspaceDocumentLink,
  ): Promise<void> => {
    const confirmed = await dialog.confirm({
      title: t(locale, 'cde.removeWorkflowDocument'),
      description: documentLinkTitle(link),
      confirmLabel: t(locale, 'permissions.removeEntry'),
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await api.delete(`/workflow-instances/${instance.id}/document-links/${link.id}`);
      showToast({ tone: 'success', title: t(locale, 'cde.workflowDocumentRemoved') });
      await load();
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.removeDocumentFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotRemoveWorkflowDocument'),
      });
    }
  };

  if (!workspaceId)
    return (
      <EmptyState title={t(locale, 'transmittal.noWorkspaceSelected')} message={t(locale, 'cde.selectAWorkspaceToViewWorkflows')} />
    );

  const activeWorkflowCount = instances.filter((instance) =>
    ACTIVE_WORKFLOW_STATUSES.has(instance.status),
  ).length;
  const waitingApprovalCount = instances.filter((instance) =>
    workflowCanApprove(instance.status),
  ).length;
  const waitingChangesCount = instances.filter(
    (instance) => instance.status === 'waiting_changes',
  ).length;
  const completedWorkflowCount = instances.filter((instance) =>
    ['approved', 'rejected', 'cancelled'].includes(instance.status),
  ).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <PanelToolbar
        title={t(locale, 'cde.workflowDashboard')}
        loading={loading}
        onRefresh={load}
        primaryLabel={t(locale, 'cde.createTemplate')}
        onPrimary={() => resetBuilder()}
      />
      <WorkflowControlBar
        statusFilter={workflowStatusFilter}
        onStatusFilterChange={setWorkflowStatusFilter}
      />
      <div className="grid gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryPill label={t(locale, 'cde.active')} value={activeWorkflowCount} />
        <SummaryPill
          label={t(locale, 'cde.waitingApproval')}
          value={waitingApprovalCount}
          tone={waitingApprovalCount > 0 ? 'warning' : 'neutral'}
        />
        <SummaryPill
          label={t(locale, 'cde.waitingChanges')}
          value={waitingChangesCount}
          tone={waitingChangesCount > 0 ? 'warning' : 'neutral'}
        />
        <SummaryPill label={t(locale, 'transmittal.reviewCompleted')} value={completedWorkflowCount} />
      </div>
      {error && <ErrorBanner message={error} />}
      {builderOpen && (
        <section className="m-4 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-950">
                {editingTemplateId ? t(locale, 'cde.editWorkflowTemplate') : t(locale, 'cde.workflowTemplateBuilder')}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {t(locale, 'cde.workflowBuilderHint')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="dms-button-secondary h-9"
                onClick={() => setBuilderOpen(false)}
              >
                {t(locale, 'transmittal.cancel')}
              </button>
              <button type="button" className="dms-button-primary h-9" onClick={saveTemplate}>
                <CheckIcon size={14} />
                {t(locale, 'cde.saveTemplate')}
              </button>
            </div>
          </div>
          <div className="mt-4 grid gap-3 lg:grid-cols-4">
            <label className="block">
              <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'files.name')}</span>
              <input
                value={templateName}
                onChange={(event) => setTemplateName(event.currentTarget.value)}
                className="dms-focus mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
                placeholder={t(locale, 'cde.documentApproval')}
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'cde.documentType')}</span>
              <input
                value={templateDocumentType}
                onChange={(event) => setTemplateDocumentType(event.currentTarget.value)}
                className="dms-focus mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
                placeholder={t(locale, 'cde.contractDrawingReport')}
              />
            </label>
            <label className="block lg:col-span-2">
              <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'transmittal.description')}</span>
              <input
                value={templateDescription}
                onChange={(event) => setTemplateDescription(event.currentTarget.value)}
                className="dms-focus mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
                placeholder={t(locale, 'cde.whenThisWorkflowShouldBeUsed')}
              />
            </label>
          </div>
          <label className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={templateActive}
              onChange={(event) => setTemplateActive(event.currentTarget.checked)}
              className="h-4 w-4 rounded border-slate-300 text-sky-700 focus:ring-sky-500"
            />
            {t(locale, 'cde.activeTemplate')}
          </label>
          <div className="mt-4 space-y-3">
            {draftSteps.map((step, index) => (
              <div
                key={step.localId}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
                  <div className="grid flex-1 gap-3 md:grid-cols-2 xl:grid-cols-6">
                    <label className="block xl:col-span-2">
                      <span className="text-xs font-semibold uppercase text-slate-500">
                        {t(locale, 'cde.stepName')}
                      </span>
                      <input
                        value={step.name}
                        onChange={(event) =>
                          updateDraftStep(step.localId, { name: event.currentTarget.value })
                        }
                        className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold uppercase text-slate-500">
                        {t(locale, 'cde.assigneeType')}
                      </span>
                      <select
                        value={step.assigneeType}
                        onChange={(event) => {
                          const assigneeType = event.currentTarget.value;
                          updateDraftStep(step.localId, {
                            assigneeType,
                            assigneeValue:
                              assigneeType === 'dynamic'
                                ? 'submitter'
                                : assigneeType === 'user'
                                  ? (memberOptions[0]?.value ?? '')
                                  : WORKSPACE_ROLE_OPTIONS[0],
                          });
                        }}
                        className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                      >
                        <option value="user">{t(locale, 'transmittal.recipientUser')}</option>
                        <option value="workspace_role">{t(locale, 'cde.workspaceRole')}</option>
                        <option value="role">{t(locale, 'transmittal.role')}</option>
                        <option value="dynamic">{t(locale, 'cde.dynamic')}</option>
                      </select>
                    </label>
                    <label className="block xl:col-span-2">
                      <span className="text-xs font-semibold uppercase text-slate-500">
                        {t(locale, 'cde.assignee')}
                      </span>
                      {step.assigneeType === 'user' ? (
                        <select
                          value={step.assigneeValue}
                          onChange={(event) =>
                            updateDraftStep(step.localId, {
                              assigneeValue: event.currentTarget.value,
                            })
                          }
                          className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                        >
                          {memberOptions.length > 0 ? (
                            memberOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {optionLabel(option, locale)}
                              </option>
                            ))
                          ) : (
                            <option value="">{t(locale, 'transmittal.noMembersAvailable')}</option>
                          )}
                        </select>
                      ) : step.assigneeType === 'dynamic' ? (
                        <select
                          value={step.assigneeValue}
                          onChange={(event) =>
                            updateDraftStep(step.localId, {
                              assigneeValue: event.currentTarget.value,
                            })
                          }
                          className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                        >
                          <option value="submitter">{t(locale, 'cde.submitter')}</option>
                        </select>
                      ) : (
                        <select
                          value={step.assigneeValue}
                          onChange={(event) =>
                            updateDraftStep(step.localId, {
                              assigneeValue: event.currentTarget.value,
                            })
                          }
                          className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                        >
                          {WORKSPACE_ROLE_OPTIONS.map((role) => (
                            <option key={role} value={role}>
                              {cdeValueLabel(locale, role)}
                            </option>
                          ))}
                        </select>
                      )}
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold uppercase text-slate-500">
                        {t(locale, 'cde.deadlineHours')}
                      </span>
                      <input
                        value={step.deadlineHours}
                        onChange={(event) =>
                          updateDraftStep(step.localId, {
                            deadlineHours: event.currentTarget.value.replace(/[^0-9]/g, ''),
                          })
                        }
                        className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold uppercase text-slate-500">{t(locale, 'cde.mode')}</span>
                      <select
                        value={step.approvalMode}
                        onChange={(event) =>
                          updateDraftStep(step.localId, { approvalMode: event.currentTarget.value })
                        }
                        className="dms-focus mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                      >
                        {WORKFLOW_APPROVAL_MODE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {optionLabel(option, locale)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="dms-button-secondary h-9 px-3 text-xs"
                      onClick={() => reorderDraftStep(step.localId, -1)}
                      disabled={index === 0}
                    >
                      {t(locale, 'cde.up')}
                    </button>
                    <button
                      type="button"
                      className="dms-button-secondary h-9 px-3 text-xs"
                      onClick={() => reorderDraftStep(step.localId, 1)}
                      disabled={index === draftSteps.length - 1}
                    >
                      {t(locale, 'cde.down')}
                    </button>
                    <button
                      type="button"
                      className="dms-button-secondary h-9 px-3 text-xs text-red-600"
                      onClick={() => removeDraftStep(step.localId)}
                      disabled={draftSteps.length === 1}
                    >
                      {t(locale, 'permissions.removeEntry')}
                    </button>
                  </div>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={step.allowReject}
                      onChange={(event) =>
                        updateDraftStep(step.localId, { allowReject: event.currentTarget.checked })
                      }
                    />
                    {t(locale, 'cde.allowReject')}
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={step.allowRequestChanges}
                      onChange={(event) =>
                        updateDraftStep(step.localId, {
                          allowRequestChanges: event.currentTarget.checked,
                        })
                      }
                    />
                    {t(locale, 'cde.allowRequestChanges')}
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={step.allowDelegate}
                      onChange={(event) =>
                        updateDraftStep(step.localId, {
                          allowDelegate: event.currentTarget.checked,
                        })
                      }
                    />
                    {t(locale, 'cde.allowDelegate')}
                  </label>
                  <input
                    value={step.description}
                    onChange={(event) =>
                      updateDraftStep(step.localId, { description: event.currentTarget.value })
                    }
                    className="dms-focus rounded-md border border-slate-200 bg-white px-3 py-2 text-sm"
                    placeholder={t(locale, 'cde.stepNote')}
                  />
                </div>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="dms-button-secondary mt-3 h-9"
            onClick={() =>
              setDraftSteps((current) => [
                ...current,
                createBlankStep(current.length + 1, memberOptions[0]?.value ?? ''),
              ])
            }
          >
            <PlusIcon size={14} />
            {t(locale, 'cde.addStep')}
          </button>
        </section>
      )}
      <div className="grid min-h-0 flex-1 gap-4 overflow-auto p-4 xl:grid-cols-[360px_1fr]">
        <section>
          <h3 className="mb-3 text-sm font-semibold text-slate-800">{t(locale, 'cde.templates')}</h3>
          <div className="space-y-3">
            {templates.map((template) => (
              <article
                key={template.id}
                className="rounded-lg border border-slate-200 bg-white p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-950">{template.name}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {template.documentType ?? t(locale, 'cde.anyDocument')} · {t(locale, 'cde.stepsCount', template.steps.length)}
                    </p>
                  </div>
                  <StatusBadge value={template.isActive ? 'active' : 'inactive'} />
                </div>
                <div className="mt-3">
                  <WorkflowStepDiagram steps={template.steps} compact />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="dms-button-secondary h-8 px-3 text-xs"
                    onClick={() => resetBuilder(template)}
                  >
                    {t(locale, 'transmittal.edit')}
                  </button>
                  <button
                    type="button"
                    className="dms-button-secondary h-8 px-3 text-xs"
                    onClick={() => toggleTemplate(template)}
                  >
                    {template.isActive ? t(locale, 'cde.disable') : t(locale, 'cde.enable')}
                  </button>
                  <button
                    type="button"
                    className="dms-focus rounded-md px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                    onClick={() => deleteTemplate(template)}
                  >
                    {t(locale, 'transmittal.delete')}
                  </button>
                </div>
              </article>
            ))}
            {templates.length === 0 && (
              <EmptyState
                title={t(locale, 'cde.noWorkflowTemplates')}
                message={t(locale, 'cde.createATemplateBeforeSubmittingFileVersionsForApproval')}
              />
            )}
          </div>
        </section>
        <section>
          <h3 className="mb-3 text-sm font-semibold text-slate-800">{t(locale, 'cde.workflowInstances')}</h3>
          <div className="space-y-3">
            {instances.map((instance) => (
              <article
                key={instance.id}
                className="rounded-lg border border-slate-200 bg-white p-4"
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-950">
                      {instance.fileName ?? instance.fileId}
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      {instance.workflowTemplateName ?? instance.workflowTemplateId} -{' '}
                      {instance.currentStepName ?? t(locale, 'cde.noActiveStep')}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {t(locale, 'cde.submittedBy')} {instance.startedByName ?? instance.startedBy} -{' '}
                      {formatDate(instance.startedAt, locale, timeZone)}
                    </p>
                  </div>
                  <StatusBadge value={instance.status} />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {workflowCanApprove(instance.status) && (
                    <>
                      <button
                        type="button"
                        className="dms-button-primary h-8 text-xs"
                        onClick={() => runAction(instance, 'approve')}
                      >
                        {t(locale, 'transmittal.approve')}
                      </button>
                      <button
                        type="button"
                        className="dms-button-secondary h-8 text-xs"
                        onClick={() => runAction(instance, 'request-changes')}
                      >
                        {t(locale, 'cde.requestChanges')}
                      </button>
                      <button
                        type="button"
                        className="dms-focus cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                        onClick={() => runAction(instance, 'reject')}
                      >
                        {t(locale, 'transmittal.reject')}
                      </button>
                      <button
                        type="button"
                        className="dms-button-secondary h-8 text-xs"
                        onClick={() => runDelegate(instance)}
                      >
                        {t(locale, 'transmittal.delegate')}
                      </button>
                    </>
                  )}
                  {workflowCanCancel(instance.status) && (
                    <button
                      type="button"
                      className="dms-link-button text-xs"
                      onClick={() => runAction(instance, 'cancel')}
                    >
                      {t(locale, 'transmittal.cancel')}
                    </button>
                  )}
                  {instance.status === 'waiting_changes' && (
                    <button
                      type="button"
                      className="dms-button-primary h-8 text-xs"
                      onClick={() => runAction(instance, 'resubmit')}
                    >
                      {t(locale, 'cde.resubmit')}
                    </button>
                  )}
                  {['waiting_approval', 'running'].includes(instance.status) && (
                    <button
                      type="button"
                      className="dms-button-secondary h-8 text-xs"
                      onClick={() => runAction(instance, 'remind')}
                    >
                      {t(locale, 'cde.sendReminder')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="dms-button-secondary h-8 text-xs"
                    onClick={() => attachWorkflowDocument(instance)}
                  >
                    <PlusIcon size={14} />
                    {t(locale, 'cde.attachDocument')}
                  </button>
                </div>
                <div className="mt-4">
                  <DocumentLinksList
                    links={instance.documentLinks ?? []}
                    onOpen={openWorkflowDocument}
                    onDownload={downloadWorkflowDocument}
                    onDelete={(link) => deleteWorkflowDocument(instance, link)}
                  />
                </div>
              </article>
            ))}
            {instances.length === 0 && (
              <EmptyState
                title={t(locale, 'cde.noWorkflowInstances')}
                message={t(locale, 'cde.submittedFileVersionsAndApprovalHistoryWillAppearHere')}
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export function ReportsWorkspacePanel({ workspaceId }: PanelProps): JSX.Element {
  const { locale } = useI18n();
  const { showToast } = useToast();
  const [data, setData] = useState<Record<string, unknown>>({});
  const [exportDataset, setExportDataset] = useState('tasks');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    setError(null);
    try {
      const [tasks, assignees, workflows, bottlenecks, issues, categories, queues, storage] =
        await Promise.all([
          api.get('/reports/tasks/summary', { params: { workspaceId } }),
          api.get('/reports/tasks/by-assignee', { params: { workspaceId } }),
          api.get('/reports/workflows/summary', { params: { workspaceId } }),
          api.get('/reports/workflows/bottlenecks', { params: { workspaceId } }),
          api.get('/reports/issues/summary', { params: { workspaceId } }),
          api.get('/reports/issues/by-category', { params: { workspaceId } }),
          api.get('/reports/system/queues', { params: { workspaceId } }),
          api.get('/reports/storage/usage', { params: { workspaceId } }),
        ]);
      setData({
        tasks: unwrapPayload<Record<string, unknown>>(tasks.data),
        assignees: unwrapPayload<Record<string, unknown>[]>(assignees.data),
        workflows: unwrapPayload<Record<string, unknown>>(workflows.data),
        bottlenecks: unwrapPayload<Record<string, unknown>[]>(bottlenecks.data),
        issues: unwrapPayload<Record<string, unknown>>(issues.data),
        categories: unwrapPayload<Record<string, unknown>[]>(categories.data),
        queues: unwrapPayload<Record<string, unknown>[]>(queues.data),
        storage: unwrapPayload<Record<string, unknown>[]>(storage.data),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, 'cde.reportDataIsUnavailable'));
    } finally {
      setLoading(false);
    }
  }, [workspaceId, locale]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);
  useRealtimeReload(workspaceId, load, REPORT_REALTIME_EVENTS);

  if (!workspaceId)
    return (
      <EmptyState title={t(locale, 'transmittal.noWorkspaceSelected')} message={t(locale, 'cde.selectAWorkspaceToViewReports')} />
    );

  const tasks = data.tasks as Record<string, unknown> | undefined;
  const workflows = data.workflows as Record<string, unknown> | undefined;
  const issues = data.issues as Record<string, unknown> | undefined;

  const downloadExport = async (format: 'csv' | 'xlsx' | 'pdf'): Promise<void> => {
    if (!workspaceId) return;
    try {
      const response = await api.get('/reports/export', {
        params: { workspaceId, dataset: exportDataset, format },
        responseType: 'blob',
      });
      const disposition = String(response.headers['content-disposition'] ?? '');
      const match = disposition.match(/filename="([^"]+)"/);
      const fileName = match?.[1] ?? `${exportDataset}.${format}`;
      const url = URL.createObjectURL(response.data as Blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(url);
      showToast({ tone: 'success', title: t(locale, 'cde.reportExported'), message: fileName });
    } catch (err) {
      showToast({
        tone: 'error',
        title: t(locale, 'cde.reportExportFailed'),
        message: err instanceof Error ? err.message : t(locale, 'cde.couldNotExportReport'),
      });
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <PanelToolbar title={t(locale, 'nav.reports')} loading={loading} onRefresh={load} />
      {error && <ErrorBanner message={error} />}
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <InformationManagementPanel workspaceId={workspaceId} />
        <div className="mb-4 flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-sm font-semibold text-slate-950">{t(locale, 'cde.exportReportData')}</p>
            <p className="mt-1 text-xs text-slate-500">
              {t(locale, 'cde.reportExportHint')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={exportDataset}
              onChange={(event) => setExportDataset(event.currentTarget.value)}
              className="dms-focus h-9 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700"
              aria-label={t(locale, 'cde.reportExportDataset')}
            >
              <option value="tasks">{t(locale, 'cde.tasks')}</option>
              <option value="tasks-by-assignee">{t(locale, 'cde.tasksByAssignee')}</option>
              <option value="tasks-overdue">{t(locale, 'cde.overdueTasks')}</option>
              <option value="workflows">{t(locale, 'nav.workflows')}</option>
              <option value="workflow-bottlenecks">{t(locale, 'cde.workflowBottlenecks')}</option>
              <option value="issues">{t(locale, 'cde.issues')}</option>
              <option value="issues-by-category">{t(locale, 'cde.issuesByCategory')}</option>
              <option value="queues">{t(locale, 'cde.queueStatus')}</option>
              <option value="storage">{t(locale, 'admin.workspaces.storageUsage')}</option>
            </select>
            <button
              type="button"
              className="dms-button-secondary h-9 px-3 text-xs"
              onClick={() => downloadExport('csv')}
            >
              <DownloadIcon size={13} />
              CSV
            </button>
            <button
              type="button"
              className="dms-button-secondary h-9 px-3 text-xs"
              onClick={() => downloadExport('xlsx')}
            >
              <DownloadIcon size={13} />
              XLSX
            </button>
            <button
              type="button"
              className="dms-button-secondary h-9 px-3 text-xs"
              onClick={() => downloadExport('pdf')}
            >
              <DownloadIcon size={13} />
              PDF
            </button>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <ReportTile label={t(locale, 'cde.openTasks')} value={tasks?.open} />
          <ReportTile label={t(locale, 'cde.overdueTasks')} value={tasks?.overdue} />
          <ReportTile label={t(locale, 'cde.waitingApproval')} value={workflows?.waiting} />
          <ReportTile label={t(locale, 'cde.openIssues')} value={issues?.open} />
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <ReportList
            title={t(locale, 'cde.tasksByAssignee')}
            rows={(data.assignees as Record<string, unknown>[] | undefined) ?? []}
            labelKey="assigneeName"
            valueKey="count"
          />
          <ReportList
            title={t(locale, 'cde.workflowBottlenecks')}
            rows={(data.bottlenecks as Record<string, unknown>[] | undefined) ?? []}
            labelKey="stepName"
            valueKey="count"
          />
          <ReportList
            title={t(locale, 'cde.issuesByCategory')}
            rows={(data.categories as Record<string, unknown>[] | undefined) ?? []}
            labelKey="key"
            valueKey="count"
          />
          <ReportList
            title={t(locale, 'cde.queueStatus')}
            rows={(data.queues as Record<string, unknown>[] | undefined) ?? []}
            labelKey="type"
            valueKey="count"
            secondaryKey="status"
          />
        </div>
      </div>
    </div>
  );
}

function PanelToolbar({
  title,
  loading,
  onRefresh,
  primaryLabel,
  onPrimary,
}: {
  title: string;
  loading: boolean;
  onRefresh: () => void | Promise<void>;
  primaryLabel?: string;
  onPrimary?: () => void | Promise<void>;
}): JSX.Element {
  const { locale } = useI18n();
  return (
    <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h3 className="text-lg font-semibold text-slate-950">{title}</h3>
        <p className="mt-1 text-sm text-slate-500">
          {loading ? t(locale, 'cde.loadingCurrentWorkspaceData') : t(locale, 'cde.workspaceScopedData')}
        </p>
      </div>
      <div className="flex gap-2">
        {primaryLabel && onPrimary && (
          <button type="button" className="dms-button-primary" onClick={() => onPrimary()}>
            <PlusIcon size={14} />
            {primaryLabel}
          </button>
        )}
        <button type="button" className="dms-button-secondary" onClick={() => onRefresh()}>
          <RefreshIcon size={14} />
          {t(locale, 'common.refresh')}
        </button>
      </div>
    </div>
  );
}

function StatusBadge({ value }: { value: string }): JSX.Element {
  return (
    <span
      className={clsx(
        'shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ring-1',
        statusTone(value),
      )}
    >
      {humanize(value)}
    </span>
  );
}

function EmptyState({ title, message }: { title: string; message: string }): JSX.Element {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6 text-center">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-slate-50 text-slate-400">
        <InboxIcon size={20} />
      </div>
      <p className="mt-3 text-sm font-semibold text-slate-900">{title}</p>
      <p className="mt-1 text-sm text-slate-500">{message}</p>
    </div>
  );
}

function ErrorBanner({ message }: { message: string }): JSX.Element {
  return (
    <div className="m-4 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      <AlertTriangleIcon size={18} className="mt-0.5 shrink-0" />
      <p>{message}</p>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 truncate font-semibold text-slate-900">{value}</dd>
    </div>
  );
}

function ReportTile({ label, value }: { label: string; value: unknown }): JSX.Element {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2 text-slate-500">
        <ActivityIcon size={15} />
        <p className="text-xs font-semibold uppercase tracking-wide">{label}</p>
      </div>
      <p className="mt-3 text-2xl font-semibold text-slate-950">{String(value ?? 0)}</p>
    </div>
  );
}

function ReportList({
  title,
  rows,
  labelKey,
  valueKey,
  secondaryKey,
}: {
  title: string;
  rows: Record<string, unknown>[];
  labelKey: string;
  valueKey: string;
  secondaryKey?: string;
}): JSX.Element {
  const { locale } = useI18n();
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-950">{title}</h3>
      <div className="mt-3 space-y-2">
        {rows.map((row, index) => (
          <div
            key={`${title}-${index}`}
            className="flex items-center justify-between gap-3 rounded-md bg-slate-50 px-3 py-2"
          >
            <span className="truncate text-sm text-slate-700">
              {String(row[labelKey] ?? t(locale, 'cde.unassigned'))}
              {secondaryKey ? ` · ${String(row[secondaryKey] ?? '')}` : ''}
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
              {String(row[valueKey] ?? 0)}
            </span>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-slate-500">{t(locale, 'cde.noData')}</p>}
      </div>
    </section>
  );
}

function optionLabel(option: { label?: string; labelKey?: TranslationKey }, locale: SupportedLocale): string {
  return option.labelKey ? t(locale, option.labelKey) : option.label ?? '';
}
