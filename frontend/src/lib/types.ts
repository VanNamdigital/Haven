export type WorkspaceSharingPolicy = {
  allowPublicLinks: boolean;
  allowExternalUsers: boolean;
  allowAnonymousLinks: boolean;
  requireLinkExpiry: boolean;
  requireLinkPassword: boolean;
  allowPublicDownload: boolean;
  allowPublicEdit: boolean;
  allowResharing: boolean;
  allowedExternalDomains: string[];
  blockedFileExtensions: string[];
  maxLinkExpiryDays: number | null;
};

export type WorkspaceRetentionPolicy = {
  trashRetentionDays: number;
  legalHoldEnabled: boolean;
};

export type WorkspaceSolutionProfile =
  | 'simple_drive'
  | 'internal_office'
  | 'project_management'
  | 'construction_cde'
  | 'custom';

export type Workspace = {
  id: string;
  name: string;
  type: string;
  workspaceType?: string;
  workspace_type?: string;
  /** Capability preset returned alongside the legacy workspace type fields. */
  solutionProfile?: WorkspaceSolutionProfile;
  solution_profile?: WorkspaceSolutionProfile;
  solutionProfileKey?: WorkspaceSolutionProfile;
  preset?: {
    key: string | null;
    name: string | null;
    uiModules: Array<{ key: string; label?: string }>;
  } | null;
  description: string;
  storageQuotaBytes: string;
  storageUsedBytes: string;
  storage_used_bytes?: string;
  quotaLimitBytes?: string | null;
  quota_limit_bytes?: string | null;
  accountStorageUsedBytes?: string;
  account_storage_used_bytes?: string;
  accountStorageQuotaBytes?: string;
  account_storage_quota_bytes?: string;
  storage_pool_type?: string;
  storage_pool_owner_id?: string;
  quotaStatus?: 'normal' | 'warning' | 'danger' | 'exceeded';
  quota_status?: 'normal' | 'warning' | 'danger' | 'exceeded';
  createdBy?: string;
  owner?: { id: string; name: string; email: string } | null;
  currentUserRole?: string | null;
  current_user_role?: string | null;
  memberCount?: number;
  member_count?: number;
  fileCount?: number;
  file_count?: number;
  avatarUrl?: string | null;
  avatar_url?: string | null;
  color?: string;
  tags?: string[];
  lastActivityAt?: string;
  last_activity_at?: string;
  createdAt?: string;
  created_at?: string;
  updatedAt?: string;
  updated_at?: string;
  isArchived?: boolean;
  is_archived?: boolean;
  permissions?: Record<string, boolean>;
  availableActions?: string[];
  available_actions?: string[];
  quota_note?: string;
  allowedExtensions?: string[];
  deniedExtensions?: string[];
  allowedMimeTypes?: string[];
  deniedMimeTypes?: string[];
  sharingPolicy?: Partial<WorkspaceSharingPolicy>;
  retentionPolicy?: Partial<WorkspaceRetentionPolicy>;
  capabilities?: Array<{
    key: string;
    mode: 'ACTIVE' | 'READ_ONLY' | 'DISABLED';
    enabled?: boolean;
    configuration?: Record<string, unknown>;
  }>;
};

export type AdminUser = {
  id: string;
  email: string;
  name: string;
  status: 'active' | 'deactivated' | 'locked';
  storageQuotaBytes: string;
  storageUsedBytes: string;
  teamId: string | null;
  teamQuotaBytes: string | null;
};

export type AdminSession = {
  id: string;
  keycloakSessionId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  lastSeenAt?: string;
  expiresAt?: string;
  start?: number;
  lastAccess?: number;
  clients?: Record<string, string>;
};

export type WorkspaceCustomRole = {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  permissions: string[];
};

export type Folder = {
  id: string;
  workspaceId: string;
  parentId: string | null;
  name: string;
  path: string;
  isDeleted?: boolean;
};

export type FileItem = {
  ocrMatch?: { text: string; context?: string; score?: number };
  id: string;
  workspaceId: string;
  folderId: string;
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: string;
  currentVersionId?: string | null;
  currentVersionNumber?: number | null;
  versionNumber?: number | null;
  updatedAt: string;
  lockedBy: string | null;
  stateKey?: string | null;
  state_key?: string | null;
  isDeleted?: boolean;
  purgeRequestedAt?: string | null;
  purge_requested_at?: string | null;
  antivirusScanStatus?:
    | 'pending'
    | 'scanning'
    | 'clean'
    | 'infected'
    | 'error'
    | 'deferred'
    | 'skipped'
    | 'unsupported'
    | 'timeout';
  antivirusScanResult?: string | null;
  antivirusScanEngine?: string | null;
  antivirusScannedAt?: string | null;
};

type LinkedFileSummary = {
  id: string;
  workspaceId: string;
  folderId?: string;
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: string;
  currentVersionId?: string | null;
  antivirusScanStatus?: FileItem['antivirusScanStatus'];
  updatedAt: string;
  versionId?: string | null;
  versionNumber?: number | null;
  versionStatus?: string | null;
  customMetadata?: Record<string, unknown>;
  documentMetadata?: Record<string, unknown>;
};

export type WorkspaceDocumentLink = {
  id: string;
  workspaceId: string;
  sourceType: 'task' | 'workflow_instance' | string;
  sourceId: string;
  fileId: string;
  fileVersionId?: string | null;
  linkType: string;
  label?: string | null;
  metadataJson?: Record<string, unknown>;
  file?: LinkedFileSummary | null;
  createdBy: string;
  createdAt: string;
};

export type FileVersion = {
  id: string;
  fileId: string;
  versionNumber: number;
  sizeBytes: string;
  mimeType: string;
  checksum?: string | null;
  comment: string | null;
  status?: string;
  isCurrent: boolean;
  createdBy: string;
  createdAt: string;
  availability?: 'available' | 'pending_scan' | 'blocked_by_scan' | 'pending_deletion';
  availabilityReason?: string | null;
  comparisonEligible?: boolean;
  storageState?: 'staging' | 'final';
};

export type VersionComparisonResult = {
  scope: 'version' | 'file';
  workspaceId: string;
  fileId?: string;
  fileName?: string;
  comparison: {
      mode:
        | 'visual_content'
        | 'geometric_content'
        | 'rar_manifest'
      | 'text_line'
      | 'archive_manifest'
      | 'document_text'
      | 'cad_model_metadata'
      | 'media_metadata'
      | 'binary_metadata';
    label: string;
    compatible: boolean;
    leftKind: string;
    rightKind: string;
    reason: string;
    contentLimitBytes: number;
  };
  left: {
    fileId: string;
    fileName?: string;
    name?: string;
    versionId: string;
    versionNumber: number;
    sizeBytes: string;
    mimeType: string;
    checksum?: string | null;
    isCurrent?: boolean;
    createdAt?: string;
    extension?: string;
    extractedTextLength?: number;
  };
  right: {
    fileId: string;
    fileName?: string;
    name?: string;
    versionId: string;
    versionNumber: number;
    sizeBytes: string;
    mimeType: string;
    checksum?: string | null;
    isCurrent?: boolean;
    createdAt?: string;
    extension?: string;
    extractedTextLength?: number;
  };
    diff: {
      processing?: { id?: string; status: 'PENDING' | 'FAILED'; retryAfterMs?: number; message?: string };
      visual?: { algorithm: string; maxDimension: number; leftPages: number; rightPages: number; pages: { page: number; width: number; height: number; changedPixels: number; changedRatio: number; overlay: string; added: boolean; removed: boolean }[] };
      geometry?: { algorithm: string; tolerance: number; units: string; leftTriangles: number; rightTriangles: number; unchangedTriangles: number; addedTriangles: number; removedTriangles: number; added: number[][][]; removed: number[][][]; truncatedOverlay: boolean };
    nameChanged?: boolean;
    sizeBytes: number;
    mimeTypeChanged: boolean;
    checksumChanged: boolean | null;
    metadataChanged?: boolean;
    extensionChanged?: boolean;
    extractedTextLengthDelta?: number;
    note?: string;
    contentRead?: {
      leftBytes: number;
      rightBytes: number;
      limitBytes: number;
    };
    documentText?: {
      leftExtractedTextLength: number;
      rightExtractedTextLength: number;
      source: string;
      missing: string[];
    };
    text?: {
      algorithm: 'lcs' | 'position';
      leftLineCount: number;
      rightLineCount: number;
      unchangedLines: number;
      addedLines: number;
      removedLines: number;
      changedLines: number;
      truncated: boolean;
      sample: Array<{ type: 'added' | 'removed'; lineNumber: number; text: string }>;
    };
    archive?: {
      leftEntryCount: number;
      rightEntryCount: number;
      addedEntries: Array<{ name: string; compressedSize: number; uncompressedSize: number }>;
      removedEntries: Array<{ name: string; compressedSize: number; uncompressedSize: number }>;
      changedEntries: Array<{
        name: string;
        left: { name: string; compressedSize: number; uncompressedSize: number };
        right: { name: string; compressedSize: number; uncompressedSize: number };
      }>;
      commonEntryCount: number;
      truncated: boolean;
    };
  };
};

export type PreviewInfo = {
  fileId: string;
  fileName: string;
  mimeType: string;
  extension: string;
  sizeBytes: string;
  uploadedAt?: string;
  uploadedBy?: string;
  workspaceId?: string;
  antivirusScanStatus?:
    | 'pending'
    | 'scanning'
    | 'clean'
    | 'infected'
    | 'error'
    | 'deferred'
    | 'skipped'
    | 'unsupported'
    | 'timeout';
  antivirusScanResult?: string | null;
  antivirusScanEngine?: string | null;
  antivirusScannedAt?: string | null;
  kind:
    | 'pdf'
    | 'office'
    | 'image'
    | 'video'
    | 'audio'
    | 'cad'
    | 'model'
    | 'archive'
    | 'text'
    | 'unsupported';
  previewStatus?: 'supported' | 'unsupported';
  previewUnsupportedReason?: string;
  previewUrl: string;
  openUrl?: string;
  downloadUrl?: string;
  thumbnailUrl?: string;
  expiresInSeconds: number;
  versionId: string;
  permissions?: {
    canEdit: boolean;
    canDownload?: boolean;
  };
  capabilities?: Record<string, unknown>;
  processing?: Record<string, unknown>;
};

export type IssueItem = {
  id: string;
  workspaceId: string;
  targetType: 'file' | 'folder' | 'model_object' | 'document_page' | 'custom_point' | 'marker';
  targetId: string;
  threadType?: 'issue' | 'file_comment';
  title: string;
  description: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed' | 'reopened';
  priority: 'low' | 'medium' | 'high' | 'critical';
  severity?: 'low' | 'medium' | 'high' | 'critical' | null;
  issueCategory?: string | null;
  rootCause?: string | null;
  resolutionNote?: string | null;
  dueDate?: string | null;
  createdBy: string;
  createdByName?: string | null;
  assignedTo?: string | null;
  assignedToName?: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt?: string | null;
  messageCount?: number;
  attachmentCount?: number;
  locations?: Array<Record<string, unknown>>;
  messages?: IssueMessage[];
  attachments?: Array<Record<string, unknown>>;
  mentions?: Array<Record<string, unknown>>;
};

export type TaskItem = {
  id: string;
  workspaceId: string;
  projectId?: string | null;
  boardId?: string | null;
  title: string;
  description: string;
  taskType: string;
  status: string;
  priority: string;
  assigneeId?: string | null;
  assigneeName?: string | null;
  reporterId?: string | null;
  reporterName?: string | null;
  createdBy: string;
  createdByName?: string | null;
  dueDate?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  relatedFileId?: string | null;
  relatedFileVersionId?: string | null;
  relatedFile?: LinkedFileSummary | null;
  relatedWorkflowInstanceId?: string | null;
  relatedWorkflowStepId?: string | null;
  severity?: string | null;
  issueCategory?: string | null;
  rootCause?: string | null;
  resolutionNote?: string | null;
  commentCount?: number;
  attachmentCount?: number;
  comments?: Array<{ id: string; userId: string; comment: string; createdAt: string }>;
  attachments?: Array<Record<string, unknown>>;
  documentLinks?: WorkspaceDocumentLink[];
  activities?: Array<Record<string, unknown>>;
  createdAt: string;
  updatedAt: string;
};

export type TaskBoard = {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  taskCount: number;
  columns: Array<{ id: string; name: string; sortOrder: number; mappedStatus: string }>;
};

export type WorkflowTemplate = {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  documentType?: string | null;
  isActive: boolean;
  steps: Array<{
    id: string;
    stepOrder: number;
    name: string;
    description?: string;
    approvalMode?: string;
    assigneeType: string;
    assigneeValue: string;
    deadlineHours?: number | null;
    allowReject?: boolean;
    allowRequestChanges?: boolean;
    allowDelegate?: boolean;
  }>;
  createdAt: string;
  updatedAt: string;
};

export type WorkflowInstance = {
  id: string;
  workflowTemplateId: string;
  workflowTemplateName?: string | null;
  workspaceId: string;
  fileId: string;
  fileName?: string | null;
  fileVersionId: string;
  fileVersionNumber?: number | null;
  fileVersionStatus?: string | null;
  fileMetadataSnapshot?: Record<string, unknown>;
  documentLinks?: WorkspaceDocumentLink[];
  status: string;
  currentStepOrder?: number | null;
  currentStepName?: string | null;
  currentAssigneeId?: string | null;
  startedBy: string;
  startedByName?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
  steps?: Array<Record<string, unknown>>;
  actions?: Array<Record<string, unknown>>;
  createdAt: string;
  updatedAt: string;
};

type IssueMessage = {
  id: string;
  issueId: string;
  senderId: string;
  senderName?: string | null;
  message: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  attachments?: FileCommentAttachment[];
};

export type FileCommentAttachment = {
  id: string;
  issueId: string;
  messageId?: string | null;
  fileId?: string | null;
  uploadedFileId?: string | null;
  attachmentType: 'workspace_file' | 'uploaded_file';
  createdBy: string;
  createdAt: string;
  file?: LinkedFileSummary | null;
};

export type FileCommentThread = {
  issueId: string | null;
  workspaceId: string;
  fileId: string;
  comments: IssueMessage[];
  attachments: FileCommentAttachment[];
  updatedAt?: string;
};

export type Job = {
  id: string;
  type: string;
  status: string;
  progress: number;
  createdAt: string;
  error: string | null;
};

export type Notification = {
  id: string;
  type: string;
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
};

export type WorkspaceMember = {
  id: string;
  workspaceId: string;
  userId: string;
  role: string;
  name?: string | null;
  email?: string | null;
  user?: {
    id: string;
    name?: string | null;
    email?: string | null;
  } | null;
};

export type Tag = {
  id: string;
  workspaceId: string;
  parentId: string | null;
  name: string;
};

export type AuditLog = {
  id: string;
  workspaceId: string | null;
  userId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  createdAt: string;
};

export type ShareItem = {
  id: string;
  workspaceId?: string;
  resourceType?: 'file' | 'folder';
  resourceId?: string;
  permission: 'view' | 'comment' | 'download' | 'edit';
  grantedBy?: string;
  grantedTo?: string;
  grantedToEmail?: string;
  grantedToUser?: {
    id?: string;
    name?: string;
    email?: string;
  } | null;
  expiresAt?: string | null;
  createdAt?: string;
};

export type PublicLinkItem = {
  id: string;
  resourceType?: 'file' | 'folder';
  resourceId?: string;
  expiresAt?: string | null;
  downloadLimit?: number | null;
  downloadCount?: number;
  isRevoked?: boolean;
  hasPassword?: boolean;
  passwordHash?: string | null;
  createdBy?: string;
  createdAt?: string;
};

export type EffectiveAccessResponse = {
  members: Array<{
    id: string;
    userId: string;
    role: string;
    customRoleId: string | null;
    customRoleName: string | null;
    user: { id: string; name: string; email: string } | null;
  }>;
  shares: ShareItem[];
  publicLinks: PublicLinkItem[];
};

export type HealthStatus = {
  status?: string;
  database?: string;
  minio?: string;
  redis?: string;
  queue?: { waiting?: number; active?: number; failed?: number } | string;
  clamav?: string;
  emailProvider?: string;
  keycloakAdmin?: string;
  [key: string]: unknown;
};

export type AuditChainVerification = {
  ok?: boolean;
  valid?: boolean;
  checked?: number;
  errors?: unknown[];
  [key: string]: unknown;
};

export type SpecialAccessRequest = {
  id: string;
  requesterId: string;
  approverId: string | null;
  revokedBy: string | null;
  targetType: 'user' | 'workspace';
  targetUserId: string | null;
  targetWorkspaceId: string | null;
  permissions: string[];
  status: 'requested' | 'approved' | 'revoked' | 'expired';
  requestReason: string;
  approvalReason: string | null;
  revokeReason: string | null;
  expiresAt: string | null;
  approvedAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
};

export type DrReport = {
  name: string;
  path: string;
  updatedAt: string;
  sizeBytes: number;
  content?: Record<string, unknown>;
};

export type Transmittal = {
  id: string;
  workspaceId: string;
  transmittalNumber: string;
  title: string;
  type: 'document_transmittal' | 'shop_drawing' | 'material_submittal' | 'rfi';
  purpose: 'for_review' | 'for_approval' | 'for_information' | 'for_construction' | 'for_record';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  status:
    | 'draft'
    | 'pending_submission'
    | 'submitted'
    | 'sent'
    | 'delivered'
    | 'acknowledged'
    | 'under_review'
    | 'partially_responded'
    | 'responded'
    | 'revision_required'
    | 'resubmitted'
    | 'approved'
    | 'rejected'
    | 'closed'
    | 'cancelled'
    | 'recalled'
    | 'superseded'
    | 'overdue';
  description: string;
  senderOrgName: string;
  recipientOrgName: string;
  discipline: string;
  referenceNumber: string;
  contractPackage: string;
  tags: string[];
  confidentiality: 'internal' | 'confidential' | 'restricted';
  responseDueDate: string | null;
  sentDate: string | null;
  acknowledgedAt: string | null;
  closedDate: string | null;
  createdBy: string;
  createdByName: string | null;
  documentCount: number;
  recipientCount: number;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
  documents?: TransmittalDocument[];
  recipients?: TransmittalRecipient[];
  reviews?: TransmittalReview[];
  approvals?: TransmittalApproval[];
  comments?: TransmittalComment[];
};

export type TransmittalDocument = {
  id: string;
  transmittalId: string;
  fileId: string;
  fileVersionId: string | null;
  pinnedFileName?: string | null;
  pinnedSizeBytes?: string | null;
  supersededByItemId?: string | null;
  fileName: string;
  fileExtension: string;
  fileMimeType: string;
  fileSizeBytes: string;
  documentCode: string;
  revision: string;
  purposeOfIssue: string;
  requiredResponse: 'review_and_approve' | 'review_only' | 'approve_only' | 'for_information' | 'no_response';
  reviewerId: string | null;
  reviewerName: string | null;
  reviewDueDate: string | null;
  approvalStatus: 'pending' | 'under_review' | 'approved' | 'approved_with_comments' | 'conditionally_approved' | 'revise_and_resubmit' | 'rejected' | 'for_information' | 'no_objection' | 'cancelled';
  sortOrder: number;
  createdAt: string;
  file?: LinkedFileSummary | null;
};

export type TransmittalRecipient = {
  id: string;
  transmittalId: string;
  recipientType: 'to_user' | 'to_organization' | 'cc_user' | 'cc_organization' | 'reviewer' | 'approver' | 'observer';
  recipientUserId: string | null;
  userName: string | null;
  userEmail: string | null;
  recipientOrgName: string | null;
  recipientEmail: string | null;
  isPrimary: boolean;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  createdAt: string;
};

export type TransmittalReview = {
  id: string;
  transmittalId: string;
  documentId: string | null;
  reviewerId: string;
  reviewerName: string | null;
  status: 'pending' | 'in_progress' | 'completed';
  result: 'approved' | 'approved_with_comments' | 'revise_resubmit' | 'rejected' | 'no_comment' | null;
  comment: string | null;
  startedAt: string | null;
  completedAt: string | null;
  dueDate: string | null;
  createdAt: string;
  documentName?: string | null;
};

export type TransmittalApproval = {
  id: string;
  transmittalId: string;
  stepOrder: number;
  stepName: string;
  approverId: string;
  approverName: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'skipped';
  comment: string | null;
  decidedAt: string | null;
  createdAt: string;
};

export type TransmittalComment = {
  id: string;
  transmittalId: string;
  parentId: string | null;
  authorId: string;
  authorName: string | null;
  content: string;
  commentType: 'general' | 'technical' | 'design_issue' | 'compliance_issue' | 'rfi' | 'rfc' | 'approval_note' | 'major' | 'minor' | 'critical';
  severity: 'minor' | 'major' | 'critical' | null;
  mentions: string[];
  status: 'open' | 'in_progress' | 'responded' | 'resolved' | 'reopened' | 'closed' | 'rejected';
  resolvedAt: string | null;
  resolvedBy: string | null;
  createdAt: string;
  updatedAt: string;
  replies?: TransmittalComment[];
};

export type TransmittalAttachment = {
  id: string;
  commentId: string;
  fileId: string;
  fileName: string;
  fileSizeBytes: string;
  fileMimeType: string;
  createdAt: string;
};

export type TransmittalHistory = {
  id: string;
  transmittalId: string;
  action: string;
  actorId: string;
  actorName: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
};

export type FileAclEntry = {
  id: string;
  workspaceId: string;
  resourceType: 'file' | 'folder';
  resourceId: string;
  principalType: 'user' | 'group';
  principalId: string;
  principalName?: string;
  permission: 'view' | 'comment' | 'download' | 'edit';
  type: 'allow' | 'deny';
  inheritedFrom: string | null;
  inheritedFromName?: string | null;
  expiresAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type MetadataFieldType =
  | 'text'
  | 'number'
  | 'select'
  | 'multi_select'
  | 'date'
  | 'user'
  | 'file_ref'
  | 'checkbox';

export type MetadataFieldSource = 'WORKSPACE' | 'PRESET' | 'OVERRIDE';

export type MetadataField = {
  id: string;
  fieldKey: string;
  fieldLabel: string;
  fieldType: MetadataFieldType;
  required: boolean;
  config: Record<string, unknown>;
  displayOrder: number;
  searchable: boolean;
  aiHint: string | null;
  source: string;
};

export type MetadataValue = {
  fieldKey: string;
  value: unknown;
};

export type FileMetadataResponse = {
  fileId: string;
  values: MetadataValue[];
  completeness: {
    requiredTotal: number;
    requiredFilled: number;
  };
};

export type MetadataViolation = {
  fieldKey: string;
  code: 'REQUIRED' | 'TYPE_MISMATCH' | 'VALIDATOR_FAILED';
  message: string;
};
