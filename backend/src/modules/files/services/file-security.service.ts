import { BadRequestException, ConflictException, ForbiddenException, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { FileEditLocksService } from '@common/file-edit-locks.service';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { AntivirusScanStatus, FileEntity, FileVersionEntity, WorkspaceEntity } from '@entities/index';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { WorkspaceRole } from '@common/guards/workspace-role.enum';
import { FileCapabilityResult, isDeclaredMimeCompatible, isGloballyDeniedExtension, isUnknownMimeType, normalizeExtensionFromName, normalizeMimeType, resolveFileCapabilities } from '../file-capabilities';
import { isAvailableAntivirusScanStatus } from '../upload-antivirus-policy';
import { ProtectedFileRouteGrant, protectedFileRouteCookieName } from '../protected-file-route';
import { Inject } from '@nestjs/common';
import { AUDIT_SINK, AuditSink, FILE_POLICY_PORT, type FilePolicyPort } from '@platform/ports';
import { WopiAccessToken, ProtectedFileRoute } from '../file-service.types';

@Injectable()
export class FileSecurityService {
  constructor(
    private readonly configService: ConfigService,
    private readonly workspaceAccessService: WorkspaceAccessService,
    @Inject(AUDIT_SINK) private readonly auditService: AuditSink,
    @Optional() private readonly editLocks?: FileEditLocksService,
    @Optional() @Inject(FILE_POLICY_PORT) private readonly filePolicy?: FilePolicyPort,
  ) {}

  normalizeExtension(fileName: string): string {
      return normalizeExtensionFromName(fileName);
    }
  
  isFileAvailableAfterScan(file: Pick<FileEntity, 'antivirusScanStatus'>): boolean {
      return isAvailableAntivirusScanStatus(file.antivirusScanStatus);
    }
  
  getRouteTokenSecret(): string {
      const explicit = this.configService.get<string>('app.routeTokenSecret')?.trim();
      if (explicit) return explicit;
      throw new ServiceUnavailableException({
        message: 'Route token signing secret is not configured.',
        errorCode: 'ROUTE_TOKEN_SECRET_MISSING',
        suggestedAction: 'Set ROUTE_TOKEN_SECRET to a dedicated secret value.',
      });
    }
  
  signRoutePayload(payload: string): string {
      return createHmac('sha256', this.getRouteTokenSecret()).update(payload).digest('base64url');
    }
  
  createSignedRouteToken<T extends { exp: number }>(tokenPayload: T): string {
      const body = Buffer.from(JSON.stringify(tokenPayload), 'utf8').toString('base64url');
      const signature = this.signRoutePayload(body);
  
      return `${body}.${signature}`;
    }
  
  verifySignedRouteToken<T extends { exp: number }>(
      accessToken: string,
      errorCode: string,
    ): T {
      const [body, signature] = accessToken.split('.');
      if (!body || !signature) {
        throw new ForbiddenException({
          message: 'Invalid route access token.',
          errorCode,
          suggestedAction: 'Request a fresh URL from the application.',
        });
      }
  
      const expected = this.signRoutePayload(body);
      const signatureBuffer = Buffer.from(signature);
      const expectedBuffer = Buffer.from(expected);
      if (
        signatureBuffer.length !== expectedBuffer.length ||
        !timingSafeEqual(signatureBuffer, expectedBuffer)
      ) {
        throw new ForbiddenException({
          message: 'Invalid route access token signature.',
          errorCode,
          suggestedAction: 'Request a fresh URL from the application.',
        });
      }
  
      const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
      if (parsed.exp < Math.floor(Date.now() / 1000)) {
        throw new ForbiddenException({
          message: 'Expired route access token.',
          errorCode,
          suggestedAction: 'Request a fresh URL from the application.',
        });
      }
  
      return parsed;
    }
  
  createWopiAccessToken(
      payload: Omit<WopiAccessToken, 'exp'>,
      expiresInSeconds: number,
    ): string {
      return this.createSignedRouteToken<WopiAccessToken>({
        ...payload,
        exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
      });
    }
  
  verifyWopiAccessToken(fileId: string, accessToken: string): WopiAccessToken {
      const parsed = this.verifySignedRouteToken<WopiAccessToken>(accessToken, 'INVALID_WOPI_TOKEN');
      if (parsed.fileId !== fileId) {
        throw new ForbiddenException({
          message: 'Mismatched WOPI access token.',
          errorCode: 'EXPIRED_WOPI_TOKEN',
          suggestedAction: 'Open a fresh preview from the application.',
        });
      }
  
      return parsed;
    }
  
  buildProtectedFileRouteGrant(
      fileId: string,
      workspaceId: string,
      versionId: string,
      userId: string,
      route: ProtectedFileRoute,
      mode: 'view' | 'edit' = 'view',
    ): ProtectedFileRouteGrant & { url: string } {
      const expiresInSeconds = this.configService.getOrThrow<number>('app.presignedUrlExpirySeconds');
      const apiPublicUrl = this.configService.getOrThrow<string>('app.apiPublicUrl');
      const routeMode = route === 'office-viewer' ? mode : 'view';
      const accessToken = this.createWopiAccessToken(
        { fileId, workspaceId, versionId, userId, mode: routeMode },
        expiresInSeconds,
      );
      const query = new URLSearchParams({ versionId });
      if (route === 'office-viewer' && routeMode === 'edit') {
        query.set('mode', 'edit');
      }
      query.set('access_token', accessToken);
  
      return {
        fileId,
        cookieName: protectedFileRouteCookieName(fileId, route, routeMode),
        accessToken,
        expiresInSeconds,
        url: `${apiPublicUrl.replace(/\/$/, '')}/files/${fileId}/${route}?${query.toString()}`,
      };
    }
  
  mimeSignatureMatches(
      fileName: string,
      declaredMimeType: string,
      detectedMimeType?: string,
    ): boolean {
      return isDeclaredMimeCompatible(fileName, declaredMimeType, detectedMimeType);
    }
  
  validateTypeRestrictions(
      workspace: WorkspaceEntity,
      fileName: string,
      mimeType: string,
      detectedMimeType?: string,
    ): FileCapabilityResult {
      const capabilities = resolveFileCapabilities({ fileName, mimeType, detectedMimeType });
      const extension = capabilities.extension;
      const effectiveMimeType = capabilities.effectiveMimeType;
      const deniedExtensions = workspace.deniedExtensions.map((value) => value.toLowerCase());
      const deniedMimeTypes = workspace.deniedMimeTypes.map((value) => normalizeMimeType(value));
  
      if (deniedExtensions.includes(extension) || deniedMimeTypes.includes(effectiveMimeType)) {
        throw new BadRequestException({
          message: 'File type is blocked by workspace policy.',
          errorCode: 'FILE_TYPE_BLOCKED',
          suggestedAction: 'Use a file type allowed in this workspace.',
        });
      }
  
      if (!capabilities.uploadAllowed || isGloballyDeniedExtension(extension)) {
        throw new BadRequestException({
          message: 'File type is blocked by system security policy.',
          errorCode: 'FILE_TYPE_BLOCKED_BY_SECURITY_POLICY',
          suggestedAction: 'Use a non-executable document type.',
        });
      }
  
      const allowedExtensions = workspace.allowedExtensions.map((value) => value.toLowerCase());
      if (allowedExtensions.length > 0 && !allowedExtensions.includes(extension)) {
        throw new BadRequestException({
          message: 'File extension is not in the workspace allow-list.',
          errorCode: 'FILE_EXTENSION_NOT_ALLOWED',
          suggestedAction: 'Upload a file extension listed in workspace settings.',
        });
      }
  
      const allowedMimeTypes = workspace.allowedMimeTypes.map((value) => normalizeMimeType(value));
      const shouldEnforceMimeAllowList =
        allowedMimeTypes.length > 0 &&
        !isUnknownMimeType(effectiveMimeType) &&
        (allowedExtensions.length === 0 || !allowedExtensions.includes(extension));
      if (shouldEnforceMimeAllowList && !allowedMimeTypes.includes(effectiveMimeType)) {
        throw new BadRequestException({
          message: 'MIME type is not in the workspace allow-list.',
          errorCode: 'MIME_TYPE_NOT_ALLOWED',
          suggestedAction: 'Upload a MIME type listed in workspace settings.',
        });
      }
  
      return capabilities;
    }
  
  async actorCanOverrideFileLock(
      actor: { id: string },
      workspaceId: string,
      fileId: string,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<boolean> {
      const role = await this.workspaceAccessService.getRole(actor.id, workspaceId);
      const canOverride =
        role === WorkspaceRole.OWNER ||
        role === WorkspaceRole.MANAGER ||
        role === WorkspaceRole.WORKSPACE_ADMIN ||
        role === WorkspaceRole.SUPER_ADMIN;
      if (canOverride) {
        await this.auditService.log({
          workspaceId,
          userId: actor.id,
          action: 'file.lock.override',
          resourceType: 'file',
          resourceId: fileId,
          ipAddress: context?.ipAddress,
          userAgent: context?.userAgent,
          details: { role },
        });
      }
      return canOverride;
    }
  
  async assertFileWritable(
      actor: { id: string },
      workspaceId: string,
      file: FileEntity,
      action: string,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<void> {
      if (this.filePolicy?.canAccess && !await this.filePolicy.canAccess(file.id, workspaceId, actor.id)) throw new ForbiddenException({ errorCode: 'CDE_WIP_RESTRICTED', message: 'Work in progress is restricted to its task team.' });
      await this.filePolicy?.assertWritable(file);
      await this.editLocks?.assertWritable(file.id);
      if (
        !file.lockedBy ||
        file.lockedBy === actor.id ||
        (await this.actorCanOverrideFileLock(actor, workspaceId, file.id, context))
      ) {
        return;
      }
  
      throw new ConflictException({
        message: `File is locked and cannot be ${action}.`,
        errorCode: 'FILE_LOCKED',
        suggestedAction:
          'Wait for the lock owner to unlock the file or request workspace admin override.',
      });
    }
  
  isPendingTempVersion(version: FileVersionEntity): boolean {
      return version.storageKey.startsWith('staging/');
    }
  
  assertVersionPromoted(version: FileVersionEntity, action: string): void {
      if (version.quotaReleasedAt) {
        throw new ForbiddenException({ message: 'Version was rejected by antivirus scanning.', errorCode: 'VERSION_QUARANTINED' });
      }
      if (version.retentionRequestedAt) {
        throw new ForbiddenException({ message: 'Version is queued for retention deletion.', errorCode: 'VERSION_PURGE_PENDING' });
      }
      if (!this.isPendingTempVersion(version)) {
        return;
      }
  
      throw new ForbiddenException({
        message: `Version cannot be ${action} until antivirus scanning has completed successfully.`,
        errorCode: 'VERSION_PENDING_SCAN',
        suggestedAction: 'Wait for a clean antivirus scan before using this version.',
      });
    }
  
  getUnsafeFileErrorCode(file: FileEntity): string {
      if (file.antivirusScanStatus === AntivirusScanStatus.PENDING) {
        return 'FILE_PENDING_SCAN';
      }
      if (file.antivirusScanStatus === AntivirusScanStatus.SCANNING) {
        return 'FILE_SCAN_RUNNING';
      }
      if (file.antivirusScanStatus === AntivirusScanStatus.TIMEOUT) {
        return 'FILE_SCAN_TIMEOUT';
      }
      if (file.antivirusScanStatus === AntivirusScanStatus.ERROR) {
        return 'FILE_SCAN_FAILED';
      }
      if (file.antivirusScanStatus === AntivirusScanStatus.INFECTED) {
        return 'FILE_REJECTED_INFECTED';
      }
      return 'FILE_UNAVAILABLE';
    }
  
  async assertFileCleanForAction(
      actor: { id: string } | null,
      file: FileEntity,
      action: string,
      context?: { ipAddress?: string; userAgent?: string },
    ): Promise<void> {
      if (this.filePolicy?.canAccess && !await this.filePolicy.canAccess(file.id, file.workspaceId, actor?.id)) throw new ForbiddenException({ errorCode: 'CDE_WIP_RESTRICTED', message: 'Work in progress is restricted to the authoring task team and project administrators.' });
      if (this.isFileAvailableAfterScan(file)) {
        return;
      }
  
      await this.auditService.log({
        workspaceId: file.workspaceId,
        userId: actor?.id ?? null,
        action: `security.antivirus.block.${action}`,
        resourceType: 'file',
        resourceId: file.id,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        details: {
          antivirusScanStatus: file.antivirusScanStatus,
          antivirusScanResult: file.antivirusScanResult,
        },
      });
  
      throw new ForbiddenException({
        message: `File cannot be ${action} until antivirus scanning has completed successfully.`,
        errorCode: this.getUnsafeFileErrorCode(file),
        suggestedAction: 'Wait for a clean antivirus scan or upload a clean replacement file.',
      });
    }
}
