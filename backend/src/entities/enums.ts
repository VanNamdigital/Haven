export enum WorkspaceType {
  PROJECT = 'project',
  DEPARTMENT = 'department',
  TEAM = 'team',
  PERSONAL = 'personal',
  ORGANIZATION = 'organization',
}

/**
 * The effective state of a capability within one workspace.
 *
 * These values deliberately use the public contract's uppercase spelling so
 * they can be persisted and returned without a translation layer.
 */
export enum CapabilityMode {
  ACTIVE = 'ACTIVE',
  READ_ONLY = 'READ_ONLY',
  DISABLED = 'DISABLED',
}

/**
 * Records whether a workspace capability still follows its profile default or
 * has been explicitly changed by a workspace administrator.
 */
export enum WorkspaceCapabilitySource {
  PROFILE = 'PROFILE',
  OVERRIDE = 'OVERRIDE',
}

export enum StoragePoolType {
  PERSONAL = 'personal',
}

export enum UserAccountStatus {
  ACTIVE = 'active',
  DEACTIVATED = 'deactivated',
  LOCKED = 'locked',
}

export enum VersionRetentionMode {
  KEEP_ALL = 'keep_all',
  KEEP_LAST_N = 'keep_last_n',
  KEEP_DAYS_N = 'keep_days_n',
}

export enum JobType {
  ANTIVIRUS_SCAN = 'antivirus_scan',
  METADATA = 'metadata',
  OCR = 'ocr',
  MODEL_CONVERSION = 'model_conversion',
}

export enum AntivirusScanStatus {
  PENDING = 'pending',
  SCANNING = 'scanning',
  CLEAN = 'clean',
  INFECTED = 'infected',
  ERROR = 'error',
  DEFERRED = 'deferred',
  SKIPPED = 'skipped',
  UNSUPPORTED = 'unsupported',
  TIMEOUT = 'timeout',
}

export enum JobStatus {
  PENDING = 'pending',
  RUNNING = 'running',
  RETRYING = 'retrying',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
}

export enum StorageReservationStatus {
  RESERVED = 'reserved',
  PENDING_SCAN = 'pending_scan',
  RELEASED = 'released',
  PROMOTED = 'promoted',
  EXPIRED = 'expired',
  REJECTED = 'rejected',
  FAILED = 'failed',
}

export enum ShareResourceType {
  FILE = 'file',
  FOLDER = 'folder',
}

export enum SharePermission {
  VIEW = 'view',
  COMMENT = 'comment',
  EDIT = 'edit',
  DOWNLOAD = 'download',
}

export enum SpecialAccessStatus {
  REQUESTED = 'requested',
  APPROVED = 'approved',
  REVOKED = 'revoked',
  EXPIRED = 'expired',
}

export enum SpecialAccessTargetType {
  USER = 'user',
  WORKSPACE = 'workspace',
}

export enum IssueStatus {
  OPEN = 'open',
  IN_PROGRESS = 'in_progress',
  RESOLVED = 'resolved',
  CLOSED = 'closed',
  REOPENED = 'reopened',
}

export enum IssuePriority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

export enum IssueTargetType {
  FILE = 'file',
  FOLDER = 'folder',
  MODEL_OBJECT = 'model_object',
  DOCUMENT_PAGE = 'document_page',
  CUSTOM_POINT = 'custom_point',
  MARKER = 'marker',
}

export enum IssueLocationType {
  PAGE = 'page',
  THREE_D_POINT = '3d_point',
  THREE_D_OBJECT = '3d_object',
  BBOX = 'bbox',
  CUSTOM_MARKER = 'custom_marker',
  CAMERA_VIEWPOINT = 'camera_viewpoint',
}

export enum IssueAttachmentType {
  WORKSPACE_FILE = 'workspace_file',
  UPLOADED_FILE = 'uploaded_file',
}

export enum IssueThreadType {
  ISSUE = 'issue',
  FILE_COMMENT = 'file_comment',
}

export enum FileVersionStatus {
  DRAFT = 'draft',
  WAITING_APPROVAL = 'waiting_approval',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  CHANGES_REQUESTED = 'changes_requested',
}

export enum WorkflowApprovalMode {
  SINGLE = 'single',
  ALL_REQUIRED = 'all_required',
  ANY_ONE = 'any_one',
  MAJORITY = 'majority',
  CUSTOM_RULE = 'custom_rule',
}

export enum WorkflowAssigneeType {
  USER = 'user',
  ROLE = 'role',
  DEPARTMENT = 'department',
  WORKSPACE_ROLE = 'workspace_role',
  DYNAMIC = 'dynamic',
}

export enum WorkflowInstanceStatus {
  DRAFT = 'draft',
  RUNNING = 'running',
  WAITING_APPROVAL = 'waiting_approval',
  WAITING_CHANGES = 'waiting_changes',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  CANCELLED = 'cancelled',
  EXPIRED = 'expired',
}

export enum WorkflowStepInstanceStatus {
  PENDING = 'pending',
  ACTIVE = 'active',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  CHANGES_REQUESTED = 'changes_requested',
  SKIPPED = 'skipped',
  EXPIRED = 'expired',
}

export enum ApprovalActionType {
  SUBMIT = 'submit',
  APPROVE = 'approve',
  REJECT = 'reject',
  REQUEST_CHANGES = 'request_changes',
  DELEGATE = 'delegate',
  CANCEL = 'cancel',
  REMIND = 'remind',
  ESCALATE = 'escalate',
  RESUBMIT = 'resubmit',
  SKIP = 'skip',
  EXPIRE = 'expire',
}

export enum TaskType {
  GENERAL = 'general',
  APPROVAL = 'approval',
  REVIEW = 'review',
  ISSUE = 'issue',
  DOCUMENT_UPDATE = 'document_update',
  METADATA_UPDATE = 'metadata_update',
  SCAN_REVIEW = 'scan_review',
  PREVIEW_ERROR = 'preview_error',
  CONVERSION_ERROR = 'conversion_error',
  PERMISSION_ISSUE = 'permission_issue',
}

export enum TaskStatus {
  TODO = 'todo',
  IN_PROGRESS = 'in_progress',
  WAITING = 'waiting',
  WAITING_APPROVAL = 'waiting_approval',
  NEEDS_CHANGES = 'needs_changes',
  BLOCKED = 'blocked',
  DONE = 'done',
  REJECTED = 'rejected',
  CANCELLED = 'cancelled',
  OVERDUE = 'overdue',
}

export enum TaskPriority {
  LOW = 'low',
  NORMAL = 'normal',
  HIGH = 'high',
  URGENT = 'urgent',
}

export enum TaskSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

export enum TaskIssueCategory {
  PREVIEW = 'preview',
  PERMISSION = 'permission',
  METADATA = 'metadata',
  FILE_CONTENT = 'file_content',
  WORKFLOW = 'workflow',
  UPLOAD = 'upload',
  SCAN = 'scan',
  CONVERSION = 'conversion',
  VIEWER_3D = 'viewer_3d',
  SHARE = 'share',
  OTHER = 'other',
}

export enum ModelProgressStatus {
  PLANNED = 'planned',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  DELAYED = 'delayed',
  BLOCKED = 'blocked',
}

export enum FileAclPrincipalType {
  USER = 'user',
  GROUP = 'group',
}

export enum FileAclType {
  ALLOW = 'allow',
  DENY = 'deny',
}

export enum TransmittalType {
  DOCUMENT_TRANSMITTAL = 'document_transmittal',
  SHOP_DRAWING = 'shop_drawing',
  MATERIAL_SUBMITTAL = 'material_submittal',
  RFI = 'rfi',
}

export enum TransmittalPurpose {
  FOR_REVIEW = 'for_review',
  FOR_APPROVAL = 'for_approval',
  FOR_INFORMATION = 'for_information',
  FOR_CONSTRUCTION = 'for_construction',
  FOR_RECORD = 'for_record',
}

export enum TransmittalPriority {
  LOW = 'low',
  NORMAL = 'normal',
  HIGH = 'high',
  URGENT = 'urgent',
}

export enum TransmittalStatus {
  DRAFT = 'draft',
  PENDING_SUBMISSION = 'pending_submission',
  SUBMITTED = 'submitted',
  SENT = 'sent',
  DELIVERED = 'delivered',
  ACKNOWLEDGED = 'acknowledged',
  UNDER_REVIEW = 'under_review',
  PARTIALLY_RESPONDED = 'partially_responded',
  RESPONDED = 'responded',
  REVISION_REQUIRED = 'revision_required',
  RESUBMITTED = 'resubmitted',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  CLOSED = 'closed',
  CANCELLED = 'cancelled',
  RECALLED = 'recalled',
  SUPERSEDED = 'superseded',
  OVERDUE = 'overdue',
}

export enum TransmittalConfidentiality {
  INTERNAL = 'internal',
  CONFIDENTIAL = 'confidential',
  RESTRICTED = 'restricted',
}

export enum RequiredResponse {
  REVIEW_AND_APPROVE = 'review_and_approve',
  REVIEW_ONLY = 'review_only',
  APPROVE_ONLY = 'approve_only',
  FOR_INFORMATION = 'for_information',
  NO_RESPONSE = 'no_response',
}

export enum TransmittalDocumentApprovalStatus {
  PENDING = 'pending',
  UNDER_REVIEW = 'under_review',
  APPROVED = 'approved',
  APPROVED_WITH_COMMENTS = 'approved_with_comments',
  CONDITIONALLY_APPROVED = 'conditionally_approved',
  REVISE_AND_RESUBMIT = 'revise_and_resubmit',
  REJECTED = 'rejected',
  FOR_INFORMATION = 'for_information',
  NO_OBJECTION = 'no_objection',
  CANCELLED = 'cancelled',
}

export enum TransmittalRecipientType {
  TO_USER = 'to_user',
  TO_ORGANIZATION = 'to_organization',
  CC_USER = 'cc_user',
  CC_ORGANIZATION = 'cc_organization',
  REVIEWER = 'reviewer',
  APPROVER = 'approver',
  OBSERVER = 'observer',
}

export enum TransmittalReviewType {
  GENERAL = 'general',
  TECHNICAL = 'technical',
  COMPLIANCE = 'compliance',
  DESIGN = 'design',
  SAFETY = 'safety',
  QUALITY = 'quality',
}

export enum TransmittalReviewStatus {
  PENDING = 'pending',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  SKIPPED = 'skipped',
}

export enum TransmittalReviewResult {
  APPROVED = 'approved',
  APPROVED_WITH_COMMENTS = 'approved_with_comments',
  REVISE_AND_RESUBMIT = 'revise_and_resubmit',
  REJECTED = 'rejected',
  NO_COMMENT = 'no_comment',
}

export enum TransmittalCommentType {
  GENERAL = 'general',
  TECHNICAL = 'technical',
  DESIGN_ISSUE = 'design_issue',
  COMPLIANCE_ISSUE = 'compliance_issue',
  RFI = 'rfi',
  RFC = 'rfc',
  APPROVAL_NOTE = 'approval_note',
  MAJOR = 'major',
  MINOR = 'minor',
  CRITICAL = 'critical',
}

export enum TransmittalCommentStatus {
  OPEN = 'open',
  IN_PROGRESS = 'in_progress',
  RESPONDED = 'responded',
  RESOLVED = 'resolved',
  REOPENED = 'reopened',
  CLOSED = 'closed',
  REJECTED = 'rejected',
}

export enum TransmittalCommentSeverity {
  MAJOR = 'major',
  MINOR = 'minor',
  CRITICAL = 'critical',
}
