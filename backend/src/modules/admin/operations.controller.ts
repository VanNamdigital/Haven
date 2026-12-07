import { BadRequestException, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { AdminRoleGuard } from '@common/guards/admin-role.guard';
import { AdminGovernanceService } from './admin-governance.service';
import { AuditService } from '@modules/audit/audit.service';
import { JobsService } from '@modules/jobs/jobs.service';
import { StorageService } from '@modules/storage/storage.service';
import { FileEntity } from '@entities/file.entity';
type Actor = { id: string; roles: string[] };
@Controller('admin/operations') @UseGuards(AdminRoleGuard) @RequirePermissions(Permission.ADMIN_MANAGE)
export class OperationsController {
  constructor(private readonly db: DataSource, private readonly governance: AdminGovernanceService, private readonly audit: AuditService, private readonly jobs: JobsService, private readonly storage: StorageService) {}
  @Get() async overview(@CurrentUser() actor: Actor): Promise<unknown> {
    this.governance.assertCanManage(actor);
    const [cleanup, mail, signing, transfers, quota] = await Promise.all([
      this.db.query("SELECT id,area,object_key,status,attempts,last_error,created_at FROM object_cleanup_ledger WHERE status IN ('PENDING','BLOCKED') ORDER BY created_at LIMIT 100"),
      this.db.query("SELECT id,status,attempts,last_error,created_at FROM email_outbox WHERE status<>'SENT' ORDER BY created_at LIMIT 100"),
      this.db.query("SELECT status,count(*)::int AS count FROM esign_envelopes GROUP BY status"),
      this.db.query("SELECT status,count(*)::int AS count FROM scan_storage_transfers WHERE target_purged_at IS NULL GROUP BY status"),
      this.db.query(`SELECT w.id,w.storage_used_bytes::text AS recorded_bytes,COALESCE(sum(CASE WHEN v.storage_key NOT LIKE 'staging/%' AND v.quota_released_at IS NULL THEN v.size_bytes ELSE 0 END),0)::text AS version_bytes FROM workspaces w LEFT JOIN files f ON f.workspace_id=w.id LEFT JOIN file_versions v ON v.file_id=f.id GROUP BY w.id HAVING w.storage_used_bytes<>COALESCE(sum(CASE WHEN v.storage_key NOT LIKE 'staging/%' AND v.quota_released_at IS NULL THEN v.size_bytes ELSE 0 END),0) LIMIT 100`),
    ]);
    return { cleanup, mail, signing, transfers, quota, quotaMode: 'READ_ONLY_RECONCILIATION', observedAt: new Date().toISOString() };
  }
  @Post('cleanup/:id/retry') async retryCleanup(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string): Promise<unknown> {
    this.governance.assertCanManage(actor);
    return this.db.transaction(async manager => {
      const rows = await manager.query("WITH changed AS (UPDATE object_cleanup_ledger SET next_attempt_at=now(),status='PENDING' WHERE id=$1 AND status IN ('PENDING','BLOCKED') RETURNING id) SELECT id FROM changed", [id]);
      if (!rows.length) throw new NotFoundException('Active cleanup record not found.');
      await this.audit.log({ workspaceId: null, userId: actor.id, action: 'storage.cleanup.retry', resourceType: 'object_cleanup', resourceId: id }, manager); return { queued: true };
    });
  }
  @Post('mail/:id/retry') async retryMail(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string): Promise<unknown> {
    this.governance.assertCanManage(actor);
    return this.db.transaction(async manager => {
      const rows = await manager.query("WITH changed AS (UPDATE email_outbox SET next_attempt_at=now(),status='PENDING',attempts=0 WHERE id=$1 AND status<>'SENT' RETURNING id) SELECT id FROM changed", [id]);
      if (!rows.length) throw new NotFoundException('Pending email not found.');
      await this.audit.log({ workspaceId: null, userId: actor.id, action: 'email.outbox.retry', resourceType: 'email_outbox', resourceId: id }, manager); return { queued: true };
    });
  }
  @Post('scan/:id/retry') async retryScan(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string): Promise<unknown> {
    this.governance.assertCanManage(actor); await this.jobs.retryTrackedScan(id);
    await this.audit.log({ workspaceId: null, userId: actor.id, action: 'scan.transfer.retry', resourceType: 'scan_transfer', resourceId: id }); return { queued: true };
  }
  @Post('quarantine-candidates/:id/purge') async purgeCandidate(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string): Promise<unknown> {
    this.governance.assertCanManage(actor);
    return this.db.transaction(async manager => {
      const [binding] = await manager.query('SELECT file_id FROM scan_storage_transfers WHERE id=$1', [id]);
      if (!binding) throw new NotFoundException('Transfer not found.');
      const file = await manager.getRepository(FileEntity).findOne({ where: { id: binding.file_id }, lock: { mode: 'pessimistic_write' } });
      const [transfer] = await manager.query('SELECT * FROM scan_storage_transfers WHERE id=$1 FOR UPDATE', [id]);
      if (transfer.target_purged_at) return { purged: true };
      const [reference] = await manager.query('SELECT EXISTS(SELECT 1 FROM file_versions WHERE id=$1) AS live', [transfer.version_id]);
      if (!file || file.purgeRequestedAt || (file.legalHoldUntil && file.legalHoldUntil.getTime()>Date.now()) || transfer.status!=='CLEANED' || transfer.target_area!=='quarantine' || reference.live || file.quarantineStorageKey===transfer.target_key) throw new BadRequestException('Candidate has active ownership, transfer or governance references.');
      await this.storage.deleteQuarantineObject(transfer.target_key);
      await manager.query('UPDATE scan_storage_transfers SET target_purged_at=now() WHERE id=$1', [id]);
      await this.audit.log({ workspaceId: file.workspaceId, userId: actor.id, action: 'scan.quarantine.candidate.purge', resourceType: 'scan_transfer', resourceId: id, details: { versionId: transfer.version_id } }, manager); return { purged: true };
    });
  }
}
