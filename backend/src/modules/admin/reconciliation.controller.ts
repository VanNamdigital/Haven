import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { createHash } from 'node:crypto';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { AdminRoleGuard } from '@common/guards/admin-role.guard';
import { Permission, RequirePermissions } from '@common/decorators/permissions.decorator';
import { AdminGovernanceService } from './admin-governance.service';
import { AuditService } from '@modules/audit/audit.service';
import { AuditLogEntity } from '@entities/audit-log.entity';
import { auditHash, canonicalJson } from '@modules/audit/audit-hash';
type Actor = { id: string; roles: string[] };
const canonical = canonicalJson;
const digest = (value: unknown): string => createHash('sha256').update(canonical(value)).digest('hex');
type QuotaSnapshot = { workspaces: Array<{ id: string; owner: string; recorded: string; expected: string }>; pools: Array<{ id: string; owner: string; recorded: string; expected: string; userRecorded: string }>; ambiguous: string; active: string; ownershipExceptions: string };
@Controller('admin/reconciliation') @UseGuards(AdminRoleGuard) @RequirePermissions(Permission.ADMIN_MANAGE)
export class ReconciliationController {
  constructor(private readonly db: DataSource, private readonly governance: AdminGovernanceService, private readonly audit: AuditService) {}
  private async quota(manager: EntityManager): Promise<QuotaSnapshot> {
    const workspaces = await manager.query(`SELECT w.id,w.created_by AS owner,w.storage_used_bytes::text AS recorded,COALESCE(sum(v.size_bytes) FILTER(WHERE v.storage_key NOT LIKE 'staging/%' AND v.quota_released_at IS NULL),0)::text AS expected FROM workspaces w LEFT JOIN files f ON f.workspace_id=w.id LEFT JOIN file_versions v ON v.file_id=f.id GROUP BY w.id ORDER BY w.id`);
    const pools = await manager.query(`SELECT p.id,p.owner_user_id AS owner,p.used_bytes::text AS recorded,u.storage_used_bytes::text AS "userRecorded",COALESCE((SELECT sum(w.storage_used_bytes) FROM workspaces w WHERE w.created_by=p.owner_user_id),0)::text AS expected FROM storage_pools p JOIN users u ON u.id=p.owner_user_id WHERE p.pool_type='personal' ORDER BY p.id`);
    for (const pool of pools) pool.expected = workspaces.filter((row: QuotaSnapshot['workspaces'][number]) => row.owner === pool.owner).reduce((sum: bigint, row: QuotaSnapshot['workspaces'][number]) => sum + BigInt(row.expected), 0n).toString();
    const [guards] = await manager.query(`SELECT (SELECT count(*)::text FROM file_versions v JOIN files f ON f.id=v.file_id WHERE v.quota_released_at IS NULL AND v.storage_key NOT LIKE 'staging/%' AND (f.antivirus_scan_status<>'clean' OR f.quarantine_storage_key IS NOT NULL)) AS ambiguous, ((SELECT count(*) FROM storage_reservations WHERE released_at IS NULL AND (status='pending_scan' OR (status='reserved' AND expires_at>now())))+(SELECT count(*) FROM scan_storage_transfers WHERE status IN ('PREPARED','COMMITTED'))+(SELECT count(*) FROM files WHERE purge_requested_at IS NOT NULL)+(SELECT count(*) FROM file_versions WHERE retention_requested_at IS NOT NULL))::text AS active`);
    const [ownership] = await manager.query(`SELECT count(*)::text AS "ownershipExceptions" FROM workspaces w WHERE NOT EXISTS(SELECT 1 FROM storage_pools p JOIN users u ON u.id=p.owner_user_id WHERE p.owner_user_id=w.created_by AND p.pool_type='personal')`);
    return { workspaces, pools, ...guards, ...ownership };
  }
  private async auditSnapshot(manager: EntityManager): Promise<unknown> {
    const previous = new Map<string, string>(); let checked = 0; let legacyExceptions = 0; let canonicalExceptions = 0; let cursor = '0';
    const issues: Array<{ id: string; kind: string }> = [];
    for (;;) {
      const rows = await manager.getRepository(AuditLogEntity).createQueryBuilder('a').where('a.chain_sequence > :cursor', { cursor }).orderBy('a.chain_sequence', 'ASC').take(1000).getMany();
      if (!rows.length) break;
      for (const row of rows) {
        if (++checked > 1_000_000) throw new BadRequestException('Use an offline audit report for more than one million events.');
        const chain = row.workspaceId ?? '__global__'; let valid = row.prevHash === (previous.get(chain) ?? null);
        try { valid = valid && row.currHash === auditHash({ prevHash: row.prevHash, workspaceId: row.workspaceId, userId: row.userId, action: row.action, resourceType: row.resourceType, resourceId: row.resourceId, details: row.details ?? {}, timestamp: row.createdAt.toISOString(), ipAddress: row.ipAddress, userAgent: row.userAgent }, row.hashVersion); } catch { valid = false; }
        if (!valid) { if (row.hashVersion === 1) legacyExceptions++; else canonicalExceptions++; if (issues.length < 20) issues.push({ id: row.id, kind: row.hashVersion === 1 ? 'LEGACY_HASH_OR_LINK_EXCEPTION' : 'CANONICAL_HASH_OR_LINK_EXCEPTION' }); }
        previous.set(chain, row.currHash); cursor = String(row.chainSequence);
      }
    }
    return { checked, legacyExceptions, canonicalExceptions, issues, heads: [...previous].sort(([a], [b]) => a.localeCompare(b)), historyModified: false, policy: 'PRESERVE_HISTORY_AND_ACKNOWLEDGE_EXCEPTIONS' };
  }
  @Get() async list(@CurrentUser() actor: Actor): Promise<unknown> {
    this.governance.assertCanManage(actor); return this.db.query('SELECT id,kind,status,snapshot_sha256,decision,created_by,reviewed_by,created_at,reviewed_at,applied_at FROM governance_reconciliation_cases ORDER BY created_at DESC LIMIT 100');
  }
  @Get(':id') async get(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string): Promise<unknown> {
    this.governance.assertCanManage(actor); const [row] = await this.db.query('SELECT * FROM governance_reconciliation_cases WHERE id=$1', [id]); if (!row) throw new NotFoundException(); return row;
  }
  @Post('capture') async capture(@CurrentUser() actor: Actor, @Body() body: { kind?: string }): Promise<unknown> {
    this.governance.assertCanManage(actor); if (!['QUOTA','AUDIT'].includes(body.kind ?? '')) throw new BadRequestException('Choose QUOTA or AUDIT.');
    return this.db.transaction('REPEATABLE READ', async manager => {
      const snapshot = body.kind === 'QUOTA' ? await this.quota(manager) : await this.auditSnapshot(manager);
      // Bound administrative snapshot size. Do not persist event payloads/PII.
      if (Buffer.byteLength(canonical(snapshot)) > 2 * 1024 * 1024) throw new BadRequestException('Use an offline bounded report for this inventory size.');
      const [row] = await manager.query('INSERT INTO governance_reconciliation_cases(kind,snapshot,snapshot_sha256,created_by) VALUES($1,$2,$3,$4) RETURNING id,snapshot_sha256', [body.kind, snapshot, digest(snapshot), actor.id]);
      await this.audit.log({ workspaceId: null, userId: actor.id, action: 'governance.reconciliation.capture', resourceType: 'reconciliation_case', resourceId: row.id, details: { kind: body.kind, sha256: row.snapshot_sha256 } }, manager); return row;
    });
  }
  @Post(':id/decide') async decide(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() body: { sha256?: string; decision?: string; note?: string }): Promise<unknown> {
    this.governance.assertCanManage(actor); if (!['ACKNOWLEDGE_EXCEPTION','REPAIR_QUOTA'].includes(body.decision ?? '') || typeof body.note !== 'string' || body.note.trim().length < 10 || body.note.length > 2000) throw new BadRequestException('A concrete review decision/note is required.');
    const note = body.note.trim();
    return this.db.transaction(async manager => {
      const [row] = await manager.query('SELECT * FROM governance_reconciliation_cases WHERE id=$1 FOR UPDATE', [id]); if (!row) throw new NotFoundException();
      if (row.status !== 'OPEN' || row.created_by === actor.id || row.snapshot_sha256 !== body.sha256 || digest(row.snapshot) !== body.sha256) throw new BadRequestException('A different Super Admin must review the exact open snapshot.');
      if (body.decision === 'REPAIR_QUOTA' && (row.kind !== 'QUOTA' || row.snapshot.ambiguous !== '0' || row.snapshot.active !== '0' || row.snapshot.ownershipExceptions !== '0')) throw new BadRequestException('Reconcile ambiguous history, missing ownership and drain active ownership before quota repair.');
      await manager.query('UPDATE governance_reconciliation_cases SET status=$2,decision=$3,review_note=$4,reviewed_by=$5,reviewed_at=now() WHERE id=$1', [id, body.decision === 'REPAIR_QUOTA' ? 'APPROVED' : 'ACKNOWLEDGED', body.decision, note, actor.id]);
      await this.audit.log({ workspaceId: null, userId: actor.id, action: 'governance.reconciliation.decide', resourceType: 'reconciliation_case', resourceId: id, details: { decision: body.decision, sha256: body.sha256, note } }, manager); return { recorded: true };
    });
  }
  @Post(':id/apply') async apply(@CurrentUser() actor: Actor, @Param('id', ParseUUIDPipe) id: string): Promise<unknown> {
    this.governance.assertCanManage(actor);
    if (process.env.GOVERNANCE_RECONCILIATION_WRITES_QUIESCED !== 'true') throw new BadRequestException('Operator must stop writes/workers before applying an approved quota reconciliation.');
    return this.db.transaction(async manager => {
      await manager.query("SET LOCAL lock_timeout='5s'");
      await manager.query('LOCK TABLE workspaces,files,file_versions,storage_pools,users,storage_reservations,scan_storage_transfers IN SHARE ROW EXCLUSIVE MODE');
      const [row] = await manager.query('SELECT * FROM governance_reconciliation_cases WHERE id=$1 FOR UPDATE', [id]); if (!row) throw new NotFoundException();
      if (row.status === 'APPLIED') return { applied: true };
      if (row.status !== 'APPROVED' || row.kind !== 'QUOTA' || row.decision !== 'REPAIR_QUOTA') throw new BadRequestException('Approved quota decision required.');
      const current = await this.quota(manager);
      if (current.ambiguous !== '0' || current.active !== '0' || current.ownershipExceptions !== '0' || digest(current) !== row.snapshot_sha256) throw new BadRequestException('Snapshot changed or ownership is active/incomplete; capture and review again.');
      for (const workspace of current.workspaces) if (workspace.recorded !== workspace.expected) await manager.query('UPDATE workspaces SET storage_used_bytes=$2 WHERE id=$1', [workspace.id, workspace.expected]);
      for (const pool of current.pools) { await manager.query('UPDATE storage_pools SET used_bytes=$2 WHERE id=$1', [pool.id, pool.expected]); await manager.query('UPDATE users SET storage_used_bytes=$2 WHERE id=$1', [pool.owner, pool.expected]); }
      await manager.query("UPDATE governance_reconciliation_cases SET status='APPLIED',applied_at=now() WHERE id=$1", [id]);
      await this.audit.log({ workspaceId: null, userId: actor.id, action: 'governance.reconciliation.apply', resourceType: 'reconciliation_case', resourceId: id, details: { sha256: row.snapshot_sha256, workspaceCount: current.workspaces.length, poolCount: current.pools.length } }, manager); return { applied: true };
    });
  }
}
