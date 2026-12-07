import { t, type SupportedLocale, type TranslationKey } from './i18n';
import type { PresetLocalization } from '../features/presets/presetTypes';
import { presetText } from '../features/presets/presetLocalization';

const valueKeys: Record<string, TranslationKey> = {
  draft: 'transmittal.statusDraft',
  final: 'cde.final',
  staging: 'cde.staging',
  pending_deletion: 'cde.pendingDeletion',
  blocked_by_scan: 'cde.blocked',
  changes_requested: 'cde.needsChanges',
  todo: 'cde.toDo',
  in_progress: 'transmittal.reviewInProgress',
  waiting_approval: 'cde.waitingApproval',
  needs_changes: 'cde.needsChanges',
  waiting_changes: 'cde.waitingChanges',
  done: 'cde.done',
  approved: 'transmittal.statusApproved',
  rejected: 'transmittal.statusRejected',
  cancelled: 'transmittal.statusCancelled',
  waiting: 'cde.waiting',
  pending: 'transmittal.reviewPending',
  running: 'cde.running',
  active: 'cde.active',
  inactive: 'cde.inactive',
  blocked: 'cde.blocked',
  overdue: 'transmittal.statusOverdue',
  completed: 'transmittal.reviewCompleted',
  open: 'cde.issueOpen',
  resolved: 'transmittal.resolved',
  closed: 'transmittal.statusClosed',
  reopened: 'cde.reopened',
  urgent: 'transmittal.priorityUrgent',
  high: 'transmittal.priorityHigh',
  normal: 'transmittal.priorityNormal',
  low: 'transmittal.priorityLow',
  owner: 'admin.workspaces.owner',
  manager: 'cde.manager',
  editor: 'cde.editor',
  contributor: 'cde.contributor',
  viewer: 'cde.viewer',
  workspace_admin: 'cde.workspaceAdministrator',
  guest: 'cde.guest',
  user: 'transmittal.recipientUser',
  role: 'transmittal.role',
  workspace_role: 'cde.workspaceRole',
  dynamic: 'cde.dynamic',
  submitter: 'cde.submitter',
  file: 'cde.file',
  document: 'cde.document',
  approval: 'cde.approval',
  review: 'cde.reviewDocument',
  task: 'cde.task',
  issue: 'cde.issue',
  supporting: 'cde.supporting',
  evidence: 'cde.evidence',
  reference: 'cde.reference',
  single: 'cde.single',
  all_required: 'cde.allRequired',
  any_one: 'cde.anyOne',
  majority: 'cde.majority',
  serial: 'cde.sequential',
  parallel: 'cde.parallel',
  signed: 'cde.signed',
  voided: 'cde.voided',
  declined: 'cde.declined',
  sent: 'transmittal.statusSent',
  delivered: 'transmittal.statusDelivered',
  created: 'cde.created',
  expired: 'cde.expired',
  clean: 'cde.available',
  available: 'cde.available',
  pending_scan: 'cde.pendingScan',
  scanning: 'cde.scanning',
  rejected_infected: 'cde.rejectedInfected',
  scan_failed: 'cde.scanFailed',
  scan_timeout: 'cde.scanTimeout',
  scan_unsupported: 'cde.scanUnsupported',
  scan_deferred: 'cde.scanDeferred',
  scan_not_clean: 'cde.scanNotClean',
  scan_unknown: 'cde.scanUnknown',
  download: 'viewer.download',
  edit: 'transmittal.edit',
  view: 'common.view',
  comment: 'cde.comment',
  approve: 'transmittal.approve',
  reject: 'transmittal.reject',
  resubmit: 'cde.resubmit',
  'request-changes': 'cde.requestChanges',
  cancel: 'cde.cancelWorkflow',
  remind: 'cde.sendReminder',
  any: 'cde.anyOne',
  skipped: 'cde.skipped',
  approved_with_comments: 'transmittal.reviewApprovedWithComments',
  revise_resubmit: 'transmittal.reviewReviseResubmit',
  no_comment: 'transmittal.reviewNoComment',
  confidential: 'transmittal.confidentialityConfidential',
  restricted: 'transmittal.confidentialityRestricted',
};

/** Localize known codes without changing the values sent to the API. */
export function cdeValueLabel(locale: SupportedLocale, value: string | null | undefined): string {
  if (!value) return t(locale, 'transmittal.responseNone');
  const translation = valueKeys[value.toLowerCase()];
  return translation ? t(locale, translation) : value;
}

const isoWorkflowLabels: Record<string, { name: string; labelKey: TranslationKey }> = {
  iso_share_approval: {
    name: 'Kiểm tra và chấp thuận chia sẻ',
    labelKey: 'cde.informationCheckAndSharingApproval',
  },
  iso_publish_approval: {
    name: 'Cho phép phát hành và chấp nhận thông tin',
    labelKey: 'cde.authorizationAndAcceptanceForPublication',
  },
};

export function presetWorkflowLabel(
  locale: SupportedLocale,
  item: { key: string; name: string },
  localization?: PresetLocalization,
): string {
  if (localization?.entries[`approvalWorkflows.${item.key}.name`]) {
    return presetText(locale, localization, `approvalWorkflows.${item.key}.name`, item.name);
  }
  const builtin = isoWorkflowLabels[item.key];
  return builtin && item.name === builtin.name ? t(locale, builtin.labelKey) : item.name;
}

const isoStepLabels: Record<string, { name: string; labelKey: TranslationKey }> = {
  step_check_share: {
    name: 'Kiểm tra chất lượng và chấp thuận Shared',
    labelKey: 'cde.qualityCheckAndApprovalForShared',
  },
  step_review: {
    name: 'Lead appointed party authorization',
    labelKey: 'cde.leadAppointedPartyAuthorization',
  },
  step_approve: { name: 'Appointing party acceptance', labelKey: 'cde.appointingPartyAcceptance' },
};

export function presetStepLabel(
  locale: SupportedLocale,
  item: { key: string; name: string },
  localization?: PresetLocalization,
  workflowKey?: string,
): string {
  const path = `approvalWorkflows.${workflowKey}.steps.${item.key}.name`;
  if (localization?.entries[path]) return presetText(locale, localization, path, item.name);
  const builtin = isoStepLabels[item.key];
  return builtin && item.name === builtin.name ? t(locale, builtin.labelKey) : item.name;
}

export function approvalStepLabel(
  locale: SupportedLocale,
  workflowKey: string | undefined,
  stepKey: string,
): string {
  const step = isoStepLabels[stepKey];
  return workflowKey && isoWorkflowLabels[workflowKey] && step ? t(locale, step.labelKey) : stepKey;
}

export function approvalWorkflowLabel(
  locale: SupportedLocale,
  workflowKey: string | undefined,
): string {
  const builtin = workflowKey ? isoWorkflowLabels[workflowKey] : undefined;
  return builtin ? t(locale, builtin.labelKey) : (workflowKey ?? t(locale, 'transmittal.workflow'));
}

const isoStateLabels: Record<string, { name: string; labelKey: TranslationKey }> = {
  wip: { name: 'WIP', labelKey: 'cde.workingInformation' },
  shared: { name: 'Shared', labelKey: 'cde.sharedInformation' },
  published: { name: 'Published', labelKey: 'cde.publishedInformation' },
  archived: { name: 'Archived', labelKey: 'cde.archivedInformation' },
};

export function presetStateLabel(
  locale: SupportedLocale,
  state: { key: string; name: string },
  localization?: PresetLocalization,
): string {
  const path = `lifecycleStates.${state.key}.name`;
  if (localization?.entries[path]) return presetText(locale, localization, path, state.name);
  const builtin = isoStateLabels[state.key];
  return builtin && builtin.name === state.name ? t(locale, builtin.labelKey) : state.name;
}
