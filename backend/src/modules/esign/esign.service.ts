import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { createHash } from 'node:crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, LessThan, Repository } from 'typeorm';
import { ApprovalStepInstanceEntity, ApprovalWorkflowInstanceEntity, ESignEnvelopeEntity } from '@entities/approval-workflow-instance.entity';
import type { IEsignConnector, ESignRequest, ESignResult } from './esign-connector.interface';
import { MockEsignConnector, DocuSignConnector } from './mock-esign-connector';
import { FileEntity, FileVersionEntity, UserEntity } from '@entities/index';
import { isAvailableAntivirusScanStatus } from '@modules/files/upload-antivirus-policy';
import { AUDIT_SINK, AuditSink, OBJECT_STORAGE_PORT, ObjectStoragePort } from '@platform/ports';
import { advanceApproval } from '@modules/platform/workflow-runtime/approval-progress';

@Injectable()
export class ESignService {
  private readonly connectors: Record<string, IEsignConnector>;

  constructor(
    @InjectRepository(ESignEnvelopeEntity)
    private readonly envelopeRepo: Repository<ESignEnvelopeEntity>,
    mock: MockEsignConnector,
    docusign: DocuSignConnector,
    private readonly config: ConfigService = new ConfigService(),
    @Optional() @Inject(OBJECT_STORAGE_PORT) private readonly storage?: ObjectStoragePort,
    @Optional() @Inject(AUDIT_SINK) private readonly audit?: AuditSink,
  ) {
    this.connectors = {
      mock,
      docusign,
    };
  }

  resolveConnector(provider: string): IEsignConnector {
    const connector = this.connectors[provider];
    if (!connector || (provider === 'mock' && (this.config.get('NODE_ENV') === 'production' || this.config.get('ESIGN_ALLOW_MOCK') !== 'true'))) throw new ServiceUnavailableException({ errorCode: 'ESIGN_PROVIDER_NOT_CONFIGURED', message: 'A real e-sign provider must be configured; mock requires explicit development opt-in.' });
    connector.assertConfigured?.();
    return connector;
  }

  async createEnvelopeForResource(input: { provider: string; workspaceId: string; resourceType: string; resourceId: string; approvalStepInstanceId: string; signerUserId: string }): Promise<ESignEnvelopeEntity> {
    this.resolveConnector(input.provider);
    if (input.resourceType !== 'FILE_VERSION') throw new BadRequestException({ errorCode: 'ESIGN_VERSION_REQUIRED', message: 'Signing requires an immutable file version.' });
    const manager = this.envelopeRepo.manager;
    const version = await manager.getRepository(FileVersionEntity).findOneBy({ id: input.resourceId });
    const file = version && await manager.getRepository(FileEntity).findOneBy({ id: version.fileId, workspaceId: input.workspaceId });
    const signer = await manager.getRepository(UserEntity).findOneBy({ id: input.signerUserId });
    if (!file || !version || !signer || file.isDeleted || file.purgeRequestedAt || version.retentionRequestedAt || version.quotaReleasedAt || version.storageKey.startsWith('staging/') || !isAvailableAntivirusScanStatus(file.antivirusScanStatus)) throw new ForbiddenException('The signing file/version or signer is unavailable.');
    if (!this.storage) throw new ServiceUnavailableException('Signing storage is unavailable.');
    if (version.mimeType !== 'application/pdf' || BigInt(version.sizeBytes) > 32n * 1024n * 1024n) throw new BadRequestException('Signing supports PDF versions up to 32 MiB.');
    const content = await this.storage.readObjectRange(version.storageKey, 'bytes=0-33554432');
    if (content.length !== Number(version.sizeBytes) || !version.checksum || createHash('sha256').update(content).digest('hex') !== version.checksum.toLowerCase()) throw new BadRequestException('Signing source checksum does not match the immutable version.');
    return this.createEnvelope({ provider: input.provider, fileVersionId: version.id, signerUserId: signer.id, approvalStepInstanceId: input.approvalStepInstanceId, request: { documentName: file.name, documentContentBase64: content.toString('base64'), signerName: signer.name, signerEmail: signer.email, providerConfig: {} } });
  }

  async createEnvelope(input: {
    provider: string;
    approvalStepInstanceId?: string | null;
    fileVersionId?: string | null;
    signerUserId?: string | null;
    request: Omit<ESignRequest, 'envelopeId'>;
  }): Promise<ESignEnvelopeEntity> {
    const connector = this.resolveConnector(input.provider);
    if (input.provider !== 'mock' && !input.fileVersionId) throw new BadRequestException('A real signing request must be bound to a file version.');
    const sourceSha256 = createHash('sha256').update(Buffer.from(input.request.documentContentBase64, 'base64')).digest('hex');
    const envelope = this.envelopeRepo.create({
      provider: input.provider,
      externalEnvelopeId: null,
      approvalStepInstanceId: input.approvalStepInstanceId ?? null,
      fileVersionId: input.fileVersionId ?? null,
      status: 'CREATED',
      signerUserId: input.signerUserId ?? null,
      signedAt: null,
      providerPayload: { sourceSha256 },
    });
    let shouldSend = false;
    const saved = await this.envelopeRepo.manager.transaction(async manager => {
      const repo = manager.getRepository(ESignEnvelopeEntity);
      if (input.approvalStepInstanceId) {
        await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`esign:${input.approvalStepInstanceId}`]);
        const existing = await repo.findOneBy({ approvalStepInstanceId: input.approvalStepInstanceId, provider: input.provider });
        if (existing) {
          if (existing.fileVersionId !== (input.fileVersionId ?? null) || existing.providerPayload?.sourceSha256 !== sourceSha256) throw new BadRequestException('Signing transaction is already bound to a different source.');
          return existing;
        }
      }
      const row = await repo.save(envelope); shouldSend = true;
      if (input.approvalStepInstanceId) {
        const steps = manager.getRepository(ApprovalStepInstanceEntity);
        const step = await steps.findOne({ where: { id: input.approvalStepInstanceId }, lock: { mode: 'pessimistic_write' } });
        const instance = step && await manager.getRepository(ApprovalWorkflowInstanceEntity).findOneBy({ id: step.workflowInstanceId });
        if (!step || !instance || instance.status !== 'IN_PROGRESS' || instance.resourceType !== 'FILE_VERSION' || instance.resourceId !== row.fileVersionId || step.status !== 'IN_PROGRESS' || (step.approverUserId && step.approverUserId !== row.signerUserId) || step.eSignEnvelopeId) throw new ForbiddenException('Signing approval binding is no longer active.');
        step.approverUserId = row.signerUserId;
        step.eSignEnvelopeId = row.id;
        await steps.save(step);
      }
      if (this.audit) await this.audit.log({ workspaceId: null, userId: input.signerUserId ?? null, action: 'esign.envelope.create', resourceType: 'esign_envelope', resourceId: row.id, details: { provider: row.provider, fileVersionId: row.fileVersionId, sourceSha256 } }, manager);
      return row;
    });
    if (!shouldSend) return saved;
    const result: ESignResult = await connector.createAndSend({
      ...input.request,
      envelopeId: saved.id,
    }).catch(() => ({ ok: false, error: 'Provider request failed; reconcile the transaction ID before resending.' }));
    if (result.ok) {
      saved.externalEnvelopeId = result.externalEnvelopeId ?? null;
      saved.status = 'SENT';
      saved.providerPayload = {
        sourceSha256,
        signingUrl: result.signingUrl,
        externalEnvelopeId: result.externalEnvelopeId,
      };
    } else {
      saved.status = 'ERROR';
      saved.providerPayload = { sourceSha256, transactionId: saved.id, error: result.error };
    }
    const persisted = await this.envelopeRepo.save(saved);
    if (input.provider === 'mock' && persisted.externalEnvelopeId) {
      return this.refreshStatus(persisted.id);
    }
    return persisted;
  }

  async markSigned(envelopeId: string): Promise<ESignEnvelopeEntity> {
    const envelope = await this.refreshStatus(envelopeId);
    if (envelope.status !== 'SIGNED') throw new ForbiddenException('The provider has not verified completion.');
    return envelope;
  }

  async reconcileTransaction(id: string): Promise<ESignEnvelopeEntity> {
    const envelope = await this.envelopeRepo.findOneBy({ id });
    if (!envelope) throw new NotFoundException('Envelope not found.');
    if (envelope.externalEnvelopeId) return this.refreshStatus(id);
    const connector = this.resolveConnector(envelope.provider);
    if (!connector.findByTransactionId) throw new ServiceUnavailableException('Provider reconciliation is unavailable.');
    const externalId = await connector.findByTransactionId(envelope.id);
    if (!externalId) throw new ServiceUnavailableException({ errorCode: 'ESIGN_RECONCILIATION_PENDING', message: 'The provider has not resolved this transaction. No duplicate envelope was sent.' });
    await this.envelopeRepo.manager.transaction(async manager => {
      const repo = manager.getRepository(ESignEnvelopeEntity);
      const current = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!current) throw new NotFoundException('Envelope not found.');
      if (current.externalEnvelopeId && current.externalEnvelopeId !== externalId) throw new BadRequestException('Provider binding conflict.');
      if (!current.externalEnvelopeId && ['CREATED', 'ERROR'].includes(current.status)) {
        current.externalEnvelopeId = externalId; current.status = 'SENT';
        current.providerPayload = { ...current.providerPayload, reconciliationVerifiedAt: new Date().toISOString() };
        await repo.save(current);
        if (this.audit) await this.audit.log({ workspaceId: null, userId: current.signerUserId, action: 'esign.envelope.reconcile', resourceType: 'esign_envelope', resourceId: id, details: { externalId } }, manager);
      }
    });
    return this.refreshStatus(id);
  }

  async refreshStatus(envelopeId: string): Promise<ESignEnvelopeEntity> {
    const envelope = await this.envelopeRepo.findOne({ where: { id: envelopeId } });
    if (!envelope) {
      throw new NotFoundException({ message: 'ESign envelope not found.' });
    }
    if (!envelope.externalEnvelopeId || ['SIGNED', 'VOIDED', 'DECLINED'].includes(envelope.status)) return envelope;
    const connector = this.resolveConnector(envelope.provider);
    const status = await connector.getStatus(envelope.externalEnvelopeId);
    if (status.status === 'SIGNED') {
      if (envelope.provider !== 'mock') {
        if (!connector.getSignedDocument || !this.storage) throw new ServiceUnavailableException('Signed evidence storage is unavailable.');
        const signed = await connector.getSignedDocument(envelope.externalEnvelopeId);
        const hash = createHash('sha256').update(signed).digest('hex');
        const storageKey = `signed-evidence/${envelope.id}/${hash}.pdf`;
        const sourceVersion = envelope.fileVersionId && await this.envelopeRepo.manager.getRepository(FileVersionEntity).findOneBy({ id: envelope.fileVersionId });
        await this.storage.scheduleObjectCleanup('processed', storageKey, 'signed-evidence-compensation', sourceVersion ? sourceVersion.fileId : undefined, 24 * 60 * 60_000);
        await this.storage.putProcessedObject(storageKey, signed, 'application/pdf');
        envelope.providerPayload = { ...envelope.providerPayload, signedArtifact: { storageKey, sha256: hash, sizeBytes: String(signed.length) }, verifiedStatus: status.raw, verifiedAt: new Date().toISOString() };
      }
      envelope.status = 'SIGNED';
      envelope.signedAt = status.signedAt ?? new Date();
    } else {
      envelope.status = status.status;
    }
    return this.envelopeRepo.manager.transaction(async manager => {
      const repo = manager.getRepository(ESignEnvelopeEntity);
      const current = await repo.findOne({ where: { id: envelopeId }, lock: { mode: 'pessimistic_write' } });
      if (!current) throw new NotFoundException('Envelope not found.');
      if (['SIGNED', 'VOIDED', 'DECLINED'].includes(current.status)) return current;
      const saved = await repo.save(envelope);
      if (saved.status === 'SIGNED') await this.completeSignedApproval(manager, saved);
      if (['VOIDED', 'DECLINED'].includes(saved.status)) await this.rejectSigningApproval(manager, saved);
      if (this.audit) await this.audit.log({ workspaceId: null, userId: saved.signerUserId, action: 'esign.envelope.status', resourceType: 'esign_envelope', resourceId: saved.id, details: { provider: saved.provider, externalEnvelopeId: saved.externalEnvelopeId, status: saved.status, signedArtifact: saved.providerPayload?.signedArtifact } }, manager);
      return saved;
    });
  }

  private async completeSignedApproval(manager: EntityManager, envelope: ESignEnvelopeEntity): Promise<void> {
    if (!envelope.approvalStepInstanceId || !envelope.fileVersionId) return;
    const steps = manager.getRepository(ApprovalStepInstanceEntity);
    const binding = await steps.findOneBy({ id: envelope.approvalStepInstanceId });
    if (!binding) return;
    const instances = manager.getRepository(ApprovalWorkflowInstanceEntity);
    const instance = await instances.findOne({ where: { id: binding.workflowInstanceId }, lock: { mode: 'pessimistic_write' } });
    const step = await steps.findOne({ where: { id: binding.id }, lock: { mode: 'pessimistic_write' } });
    if (!instance || !step || instance.status !== 'IN_PROGRESS' || instance.resourceType !== 'FILE_VERSION' || instance.resourceId !== envelope.fileVersionId || step.status !== 'IN_PROGRESS' || step.eSignEnvelopeId !== envelope.id || step.approverUserId !== envelope.signerUserId) return;
    const definition = instance.definitionSnapshot.steps ?? [];
    if (!definition.find(item => item.key === step.stepKey)?.eSignRequired) return;
    step.status = 'APPROVED';
    step.decidedAt = envelope.signedAt ?? new Date();
    await steps.save(step);
    const all = await steps.findBy({ workflowInstanceId: instance.id });
    instance.status = advanceApproval(instance.definitionSnapshot, all);
    if (instance.status !== 'IN_PROGRESS') instance.completedAt = new Date();
    for (const row of all) await steps.save(row);
    await instances.save(instance);
    if (this.audit) await this.audit.log({ workspaceId: instance.workspaceId, userId: envelope.signerUserId, action: 'approval.esign.completed', resourceType: 'approval_workflow', resourceId: instance.id, details: { stepId: step.id, envelopeId: envelope.id, fileVersionId: envelope.fileVersionId, status: instance.status } }, manager);
  }

  private async rejectSigningApproval(manager: EntityManager, envelope: ESignEnvelopeEntity): Promise<void> {
    if (!envelope.approvalStepInstanceId) return;
    const steps = manager.getRepository(ApprovalStepInstanceEntity);
    const binding = await steps.findOneBy({ id: envelope.approvalStepInstanceId });
    if (!binding) return;
    const instances = manager.getRepository(ApprovalWorkflowInstanceEntity);
    const instance = await instances.findOne({ where: { id: binding.workflowInstanceId }, lock: { mode: 'pessimistic_write' } });
    const step = await steps.findOne({ where: { id: binding.id }, lock: { mode: 'pessimistic_write' } });
    if (!instance || !step || instance.status !== 'IN_PROGRESS' || step.status !== 'IN_PROGRESS' || step.eSignEnvelopeId !== envelope.id) return;
    step.status = 'REJECTED'; step.decidedAt = new Date();
    instance.status = 'REJECTED'; instance.completedAt = new Date();
    await steps.save(step); await instances.save(instance);
    if (this.audit) await this.audit.log({ workspaceId: instance.workspaceId, userId: envelope.signerUserId, action: 'approval.esign.rejected', resourceType: 'approval_workflow', resourceId: instance.id, details: { stepId: step.id, envelopeId: envelope.id, providerStatus: envelope.status } }, manager);
  }

  @Interval(60_000)
  async pollPending(): Promise<void> {
    if (!this.config.get<boolean>('app.jobWorkerEnabled')) return;
    const pending = await this.envelopeRepo.find({ where: { status: In(['SENT', 'ERROR', 'CREATED']), updatedAt: LessThan(new Date(Date.now() - 15 * 60_000)) }, order: { updatedAt: 'ASC' }, take: 50 });
    for (const envelope of pending) {
      try {
        if (!envelope.externalEnvelopeId && Date.now() - envelope.createdAt.getTime() > 120_000) await this.reconcileTransaction(envelope.id);
        else if (envelope.externalEnvelopeId) await this.refreshStatus(envelope.id);
      } catch {
        // Rotate unavailable transactions without changing status or source binding.
        await this.envelopeRepo.createQueryBuilder().update(ESignEnvelopeEntity).set({ updatedAt: new Date() }).where('id=:id AND status IN (:...statuses)', { id: envelope.id, statuses: ['SENT', 'ERROR', 'CREATED'] }).execute();
      }
    }
  }

  async receiveProviderNotification(externalId: string): Promise<void> {
    const envelope = await this.envelopeRepo.findOneBy({ provider: 'docusign', externalEnvelopeId: externalId });
    if (envelope) await this.refreshStatus(envelope.id);
  }

  async voidEnvelope(envelopeId: string, reason: string): Promise<boolean> {
    const envelope = await this.envelopeRepo.findOne({ where: { id: envelopeId } });
    if (!envelope) return false;
    if (envelope.status === 'VOIDED') return true;
    if (envelope.status === 'SIGNED' || !envelope.externalEnvelopeId) throw new ForbiddenException('Verify the provider transaction before voiding this envelope.');
    const connector = this.resolveConnector(envelope.provider);
    const ok = envelope.externalEnvelopeId
      ? await connector.voidEnvelope(envelope.externalEnvelopeId, reason)
      : true;
    if (ok) {
      await this.refreshStatus(envelope.id);
    }
    return ok;
  }
}
