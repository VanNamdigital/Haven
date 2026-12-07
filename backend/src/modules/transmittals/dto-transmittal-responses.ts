import {
  TransmittalType,
  TransmittalPurpose,
  TransmittalPriority,
  TransmittalStatus,
  TransmittalConfidentiality,
  TransmittalCommentType,
  TransmittalCommentStatus,
  TransmittalCommentSeverity,
  TransmittalReviewType,
  TransmittalReviewStatus,
  TransmittalReviewResult,
  TransmittalRecipientType,
  TransmittalDocumentApprovalStatus,
  RequiredResponse,
} from '@entities/enums';
import {
  TransmittalEntity,
  TransmittalDocumentEntity,
  TransmittalRecipientEntity,
  TransmittalReviewEntity,
  TransmittalCommentEntity,
  TransmittalAttachmentEntity,
} from '@entities/index';

export class TransmittalResponseDto {
  id!: string;
  workspaceId!: string;
  transmittalNumber!: string;
  title!: string;
  description!: string | null;
  type!: TransmittalType;
  purpose!: TransmittalPurpose;
  priority!: TransmittalPriority;
  status!: TransmittalStatus;
  confidentiality!: TransmittalConfidentiality;
  senderOrgName!: string | null;
  recipientOrgName!: string | null;
  responseDueDate!: string | null;
  sentDate!: string | null;
  closedDate!: string | null;
  previousTransmittalId!: string | null;
  supersededById!: string | null;
  recallReason!: string | null;
  cancelReason!: string | null;
  referenceNumber!: string | null;
  contractPackage!: string | null;
  discipline!: string | null;
  tags!: string[];
  createdBy!: string;
  createdAt!: string;
  updatedAt!: string;
  documents!: TransmittalDocumentResponseDto[];
  recipients!: TransmittalRecipientResponseDto[];
  reviews!: TransmittalReviewResponseDto[];
}

export class TransmittalDocumentResponseDto {
  id!: string;
  transmittalId!: string;
  fileId!: string;
  fileVersionId!: string | null;
  fileName!: string | null;
  documentCode!: string | null;
  purposeOfIssue!: string | null;
  requiredResponse!: RequiredResponse;
  reviewerId!: string | null;
  reviewDueDate!: string | null;
  approvalStatus!: TransmittalDocumentApprovalStatus;
  sortOrder!: number;
  createdAt!: string;
  updatedAt!: string;
}

export class TransmittalRecipientResponseDto {
  id!: string;
  transmittalId!: string;
  recipientType!: TransmittalRecipientType;
  recipientUserId!: string | null;
  recipientOrgName!: string | null;
  recipientEmail!: string | null;
  isPrimary!: boolean;
  acknowledgedAt!: string | null;
  openedAt!: string | null;
  downloadedAt!: string | null;
  createdAt!: string;
}

export class TransmittalReviewResponseDto {
  id!: string;
  transmittalId!: string;
  transmittalDocumentId!: string | null;
  reviewerId!: string;
  reviewType!: TransmittalReviewType;
  status!: TransmittalReviewStatus;
  result!: TransmittalReviewResult | null;
  comment!: string | null;
  startedAt!: string | null;
  completedAt!: string | null;
  dueDate!: string | null;
  createdAt!: string;
  updatedAt!: string;
}

export class TransmittalCommentResponseDto {
  id!: string;
  transmittalId!: string;
  transmittalDocumentId!: string | null;
  reviewId!: string | null;
  parentCommentId!: string | null;
  authorId!: string;
  commentType!: TransmittalCommentType;
  content!: string;
  status!: TransmittalCommentStatus;
  priority!: TransmittalPriority;
  severity!: TransmittalCommentSeverity | null;
  mentionedUserIds!: string[];
  resolvedAt!: string | null;
  resolvedBy!: string | null;
  createdAt!: string;
  updatedAt!: string;
  replies?: TransmittalCommentResponseDto[];
}

export class TransmittalAttachmentResponseDto {
  id!: string;
  transmittalId!: string | null;
  commentId!: string | null;
  fileName!: string;
  mimeType!: string | null;
  sizeBytes!: number | null;
  createdAt!: string;
}

function dateToISO(d: Date | null | undefined): string | null {
  if (!d) return null;
  return d instanceof Date ? d.toISOString() : null;
}

export function toTransmittalResponse(entity: TransmittalEntity): TransmittalResponseDto {
  return {
    id: entity.id,
    workspaceId: entity.workspaceId,
    transmittalNumber: entity.transmittalNumber,
    title: entity.title,
    description: entity.description,
    type: entity.type,
    purpose: entity.purpose,
    priority: entity.priority,
    status: entity.status,
    confidentiality: entity.confidentiality,
    senderOrgName: entity.senderOrgName,
    recipientOrgName: entity.recipientOrgName,
    responseDueDate: dateToISO(entity.responseDueDate),
    sentDate: dateToISO(entity.sentDate),
    closedDate: dateToISO(entity.closedDate),
    previousTransmittalId: entity.previousTransmittalId,
    supersededById: entity.supersededById,
    recallReason: entity.recallReason,
    cancelReason: entity.cancelReason,
    referenceNumber: entity.referenceNumber,
    contractPackage: entity.contractPackage,
    discipline: entity.discipline,
    tags: entity.tags,
    createdBy: entity.createdBy,
    createdAt: entity.createdAt instanceof Date ? entity.createdAt.toISOString() : String(entity.createdAt),
    updatedAt: entity.updatedAt instanceof Date ? entity.updatedAt.toISOString() : String(entity.updatedAt),
    documents: (entity.documents ?? []).map(toDocumentResponse),
    recipients: (entity.recipients ?? []).map(toRecipientResponse),
    reviews: (entity.reviews ?? []).map(toReviewResponse),
  };
}

export function toDocumentResponse(e: TransmittalDocumentEntity): TransmittalDocumentResponseDto {
  return {
    id: e.id,
    transmittalId: e.transmittalId,
    fileId: e.fileId,
    fileVersionId: e.fileVersionId,
    fileName: (e.file as { name?: string } | undefined)?.name ?? null,
    documentCode: e.documentCode,
    purposeOfIssue: e.purposeOfIssue,
    requiredResponse: e.requiredResponse,
    reviewerId: e.reviewerId,
    reviewDueDate: dateToISO(e.reviewDueDate),
    approvalStatus: e.approvalStatus,
    sortOrder: e.sortOrder,
    createdAt: e.createdAt instanceof Date ? e.createdAt.toISOString() : String(e.createdAt),
    updatedAt: e.updatedAt instanceof Date ? e.updatedAt.toISOString() : String(e.updatedAt),
  };
}

export function toRecipientResponse(e: TransmittalRecipientEntity): TransmittalRecipientResponseDto {
  return {
    id: e.id,
    transmittalId: e.transmittalId,
    recipientType: e.recipientType,
    recipientUserId: e.recipientUserId,
    recipientOrgName: e.recipientOrgName,
    recipientEmail: e.recipientEmail,
    isPrimary: e.isPrimary,
    acknowledgedAt: dateToISO(e.acknowledgedAt),
    openedAt: dateToISO(e.openedAt),
    downloadedAt: dateToISO(e.downloadedAt),
    createdAt: e.createdAt instanceof Date ? e.createdAt.toISOString() : String(e.createdAt),
  };
}

export function toReviewResponse(e: TransmittalReviewEntity): TransmittalReviewResponseDto {
  return {
    id: e.id,
    transmittalId: e.transmittalId,
    transmittalDocumentId: e.transmittalDocumentId,
    reviewerId: e.reviewerId,
    reviewType: e.reviewType,
    status: e.status,
    result: e.result,
    comment: e.comment,
    startedAt: dateToISO(e.startedAt),
    completedAt: dateToISO(e.completedAt),
    dueDate: dateToISO(e.dueDate),
    createdAt: e.createdAt instanceof Date ? e.createdAt.toISOString() : String(e.createdAt),
    updatedAt: e.updatedAt instanceof Date ? e.updatedAt.toISOString() : String(e.updatedAt),
  };
}

export function toCommentResponse(
  e: TransmittalCommentEntity,
  replies?: TransmittalCommentResponseDto[],
): TransmittalCommentResponseDto {
  return {
    id: e.id,
    transmittalId: e.transmittalId,
    transmittalDocumentId: e.transmittalDocumentId,
    reviewId: e.reviewId,
    parentCommentId: e.parentCommentId,
    authorId: e.authorId,
    commentType: e.commentType,
    content: e.content,
    status: e.status,
    priority: e.priority,
    severity: e.severity,
    mentionedUserIds: e.mentionedUserIds,
    resolvedAt: dateToISO(e.resolvedAt),
    resolvedBy: e.resolvedBy,
    createdAt: e.createdAt instanceof Date ? e.createdAt.toISOString() : String(e.createdAt),
    updatedAt: e.updatedAt instanceof Date ? e.updatedAt.toISOString() : String(e.updatedAt),
    replies,
  };
}

export function toAttachmentResponse(e: TransmittalAttachmentEntity): TransmittalAttachmentResponseDto {
  return {
    id: e.id,
    transmittalId: e.transmittalId,
    commentId: e.commentId,
    fileName: e.fileName,
    mimeType: e.mimeType,
    sizeBytes: e.sizeBytes,
    createdAt: e.createdAt instanceof Date ? e.createdAt.toISOString() : String(e.createdAt),
  };
}
