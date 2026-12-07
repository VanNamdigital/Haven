import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '@common/dto/pagination-query.dto';
import {
  TransmittalType,
  TransmittalPurpose,
  TransmittalPriority,
  TransmittalConfidentiality,
  TransmittalStatus,
  RequiredResponse,
  TransmittalRecipientType,
  TransmittalReviewResult,
  TransmittalCommentType,
  TransmittalCommentStatus,
  TransmittalCommentSeverity,
  TransmittalReviewStatus,
} from '@entities/enums';

export class CreateTransmittalDto {
  @IsUUID()
  workspaceId!: string;

  @IsString()
  @MaxLength(512)
  title!: string;

  @IsEnum(TransmittalType)
  type!: TransmittalType;

  @IsEnum(TransmittalPurpose)
  purpose!: TransmittalPurpose;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(TransmittalPriority)
  priority?: TransmittalPriority;

  @IsOptional()
  @IsEnum(TransmittalConfidentiality)
  confidentiality?: TransmittalConfidentiality;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  senderOrgName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  recipientOrgName?: string;

  @IsOptional()
  @IsDateString()
  responseDueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  referenceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  contractPackage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  discipline?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsUUID()
  previousTransmittalId?: string;
}

export class UpdateTransmittalDto {
  @IsOptional()
  @IsString()
  @MaxLength(512)
  title?: string;

  @IsOptional()
  @IsEnum(TransmittalType)
  type?: TransmittalType;

  @IsOptional()
  @IsEnum(TransmittalPurpose)
  purpose?: TransmittalPurpose;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsEnum(TransmittalPriority)
  priority?: TransmittalPriority;

  @IsOptional()
  @IsEnum(TransmittalConfidentiality)
  confidentiality?: TransmittalConfidentiality;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  senderOrgName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  recipientOrgName?: string;

  @IsOptional()
  @IsDateString()
  responseDueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  referenceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  contractPackage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  discipline?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}

export class AddDocumentDto {
  @IsUUID()
  fileId!: string;

  @IsOptional()
  @IsUUID()
  fileVersionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  documentCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  purposeOfIssue?: string;

  @IsOptional()
  @IsEnum(RequiredResponse)
  requiredResponse?: RequiredResponse;

  @IsOptional()
  @IsUUID()
  reviewerId?: string;

  @IsOptional()
  @IsDateString()
  reviewDueDate?: string;
}

export class AddRecipientDto {
  @IsEnum(TransmittalRecipientType)
  recipientType!: TransmittalRecipientType;

  @IsOptional()
  @IsUUID()
  recipientUserId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  recipientOrgName?: string;

  @IsOptional()
  @IsEmail()
  recipientEmail?: string;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class RecallTransmittalDto {
  @IsString()
  reason!: string;
}

export class CancelTransmittalDto {
  @IsString()
  reason!: string;
}

export class SubmitReviewDto {
  @IsEnum(TransmittalReviewResult)
  result!: TransmittalReviewResult;

  @IsOptional()
  @IsString()
  comment?: string;

  @IsOptional()
  @IsObject()
  checklistResponses?: Record<string, unknown>;
}

export class CreateCommentDto {
  @IsString()
  content!: string;

  @IsOptional()
  @IsEnum(TransmittalCommentType)
  commentType?: TransmittalCommentType;

  @IsOptional()
  @IsUUID()
  transmittalDocumentId?: string;

  @IsOptional()
  @IsUUID()
  reviewId?: string;

  @IsOptional()
  @IsUUID()
  parentCommentId?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  mentionedUserIds?: string[];

  @IsOptional()
  @IsEnum(TransmittalPriority)
  priority?: TransmittalPriority;

  @IsOptional()
  @IsEnum(TransmittalCommentSeverity)
  severity?: TransmittalCommentSeverity;
}

export class ResolveCommentDto {
  @IsOptional()
  @IsString()
  resolution?: string;
}

export class DelegateReviewDto {
  @IsUUID()
  delegateToUserId!: string;
}

export class ListTransmittalsDto extends PaginationQueryDto {
  @IsUUID()
  workspaceId!: string;

  @IsOptional()
  @IsEnum(TransmittalStatus)
  status?: TransmittalStatus;

  @IsOptional()
  @IsEnum(TransmittalType)
  type?: TransmittalType;

  @IsOptional()
  @IsString()
  discipline?: string;

  @IsOptional()
  @IsString()
  search?: string;
}

export class ListReviewTasksDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(TransmittalReviewStatus)
  status?: TransmittalReviewStatus;

  @IsOptional()
  @IsUUID()
  transmittalId?: string;

  @IsOptional()
  @IsUUID()
  workspaceId?: string;
}

export class CommentRegisterQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  workspaceId?: string;

  @IsOptional()
  @IsEnum(TransmittalCommentStatus)
  status?: TransmittalCommentStatus;

  @IsOptional()
  @IsEnum(TransmittalCommentType)
  commentType?: TransmittalCommentType;

  @IsOptional()
  @IsUUID()
  authorId?: string;
}
