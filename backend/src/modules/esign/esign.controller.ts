import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import { Response } from 'express';
import { DataSource } from 'typeorm';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { createHash } from 'node:crypto';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { ESignEnvelopeEntity } from '@entities/approval-workflow-instance.entity';
import { FileEntity, FileVersionEntity } from '@entities/index';
import { WorkspaceAccessService } from '@modules/workspaces/workspace-access.service';
import { StorageService } from '@modules/storage/storage.service';
import { AuditService } from '@modules/audit/audit.service';
import { ESignService } from './esign.service';
class VoidDto { @IsString() @MinLength(1) @MaxLength(1000) reason!: string; }

@Controller('workspaces/:workspaceId/esign')
export class ESignController {
  constructor(private readonly db: DataSource, private readonly access: WorkspaceAccessService, private readonly esign: ESignService, private readonly storage: StorageService, private readonly audit: AuditService) {}
  private async authorized(userId: string, workspaceId: string, id: string, adminOnly = false): Promise<ESignEnvelopeEntity> {
    const envelope = await this.db.getRepository(ESignEnvelopeEntity).findOneBy({ id });
    const version = envelope?.fileVersionId && await this.db.getRepository(FileVersionEntity).findOneBy({ id: envelope.fileVersionId });
    const file = version && await this.db.getRepository(FileEntity).findOneBy({ id: version.fileId, workspaceId });
    if (!envelope || !file || file.purgeRequestedAt || !version || version.retentionRequestedAt) throw new NotFoundException('Signing resource unavailable.');
    const admin = await this.access.hasEffectivePermissions(userId, workspaceId, [Permission.WORKSPACE_ADMIN]);
    if (!await this.access.hasEffectivePermissions(userId, workspaceId, [Permission.VIEW]) || (!admin && (adminOnly || envelope.signerUserId !== userId))) throw new ForbiddenException('Signing resource permission is required.');
    return envelope;
  }
  private summary(envelope: ESignEnvelopeEntity): Record<string, unknown> {
    return { id: envelope.id, provider: envelope.provider, status: envelope.status, fileVersionId: envelope.fileVersionId, signedAt: envelope.signedAt, createdAt: envelope.createdAt, externalEnvelopeId: envelope.externalEnvelopeId, hasSignedEvidence: Boolean(envelope.providerPayload?.signedArtifact) };
  }
  @Get() @RequirePermissions(Permission.VIEW)
  async list(@CurrentUser() user: { id: string }, @Param('workspaceId', ParseUUIDPipe) workspaceId: string): Promise<unknown> {
    const admin = await this.access.hasEffectivePermissions(user.id, workspaceId, [Permission.WORKSPACE_ADMIN]);
    if (!await this.access.hasEffectivePermissions(user.id, workspaceId, [Permission.VIEW])) throw new ForbiddenException();
    const query = this.db.getRepository(ESignEnvelopeEntity).createQueryBuilder('e').innerJoin(FileVersionEntity, 'v', 'v.id=e.file_version_id').innerJoin(FileEntity, 'f', 'f.id=v.file_id').where('f.workspace_id=:workspaceId AND f.purge_requested_at IS NULL AND v.retention_requested_at IS NULL', { workspaceId });
    if (!admin) query.andWhere('e.signer_user_id=:userId', { userId: user.id });
    const canDownloadEvidence = admin && await this.access.hasEffectivePermissions(user.id, workspaceId, [Permission.DOWNLOAD]);
    const canVoid = admin && await this.access.hasEffectivePermissions(user.id, workspaceId, [Permission.APPROVE]);
    return (await query.orderBy('e.created_at', 'DESC').take(100).getMany()).map(item => ({ ...this.summary(item), canDownloadEvidence, canVoid: canVoid && Boolean(item.externalEnvelopeId) && !['SIGNED', 'VOIDED', 'DECLINED'].includes(item.status) }));
  }
  @Post(':id/reconcile') @RequirePermissions(Permission.APPROVE)
  async reconcile(@CurrentUser() user: { id: string }, @Param('workspaceId', ParseUUIDPipe) workspaceId: string, @Param('id', ParseUUIDPipe) id: string): Promise<unknown> {
    await this.authorized(user.id, workspaceId, id);
    if (!await this.access.hasEffectivePermissions(user.id, workspaceId, [Permission.APPROVE])) throw new ForbiddenException();
    return this.summary(await this.esign.reconcileTransaction(id));
  }
  @Post(':id/void') @RequirePermissions(Permission.WORKSPACE_ADMIN, Permission.APPROVE)
  async void(@CurrentUser() user: { id: string }, @Param('workspaceId', ParseUUIDPipe) workspaceId: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VoidDto): Promise<unknown> {
    await this.authorized(user.id, workspaceId, id, true);
    if (!await this.access.hasEffectivePermissions(user.id, workspaceId, [Permission.APPROVE])) throw new ForbiddenException();
    await this.esign.voidEnvelope(id, dto.reason);
    await this.audit.log({ workspaceId, userId: user.id, action: 'esign.envelope.void.request', resourceType: 'esign_envelope', resourceId: id, details: { reason: dto.reason } });
    return this.summary(await this.esign.refreshStatus(id));
  }
  @Get(':id/evidence') @RequirePermissions(Permission.WORKSPACE_ADMIN, Permission.DOWNLOAD)
  async evidence(@CurrentUser() user: { id: string }, @Param('workspaceId', ParseUUIDPipe) workspaceId: string, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response): Promise<void> {
    const envelope = await this.authorized(user.id, workspaceId, id, true);
    if (!await this.access.hasEffectivePermissions(user.id, workspaceId, [Permission.DOWNLOAD])) throw new ForbiddenException();
    const artifact = envelope.providerPayload?.signedArtifact as { storageKey?: string; sha256?: string; sizeBytes?: string } | undefined;
    if (envelope.status !== 'SIGNED' || !artifact?.storageKey || !artifact.sha256 || !artifact.sizeBytes) throw new NotFoundException('Signed evidence unavailable.');
    const head = await this.storage.headProcessedObject(artifact.storageKey);
    if (head.size > 64 * 1024 * 1024 || String(head.size) !== artifact.sizeBytes) throw new BadRequestException('Signed evidence integrity failed.');
    const bytes = await this.storage.readProcessedObject(artifact.storageKey);
    if (createHash('sha256').update(bytes).digest('hex') !== artifact.sha256) throw new BadRequestException('Signed evidence integrity failed.');
    await this.audit.log({ workspaceId, userId: user.id, action: 'esign.evidence.download', resourceType: 'esign_envelope', resourceId: id, details: { sha256: artifact.sha256 } });
    res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('Content-Disposition', `attachment; filename="signed-${id}.pdf"`); res.send(bytes);
  }
}
