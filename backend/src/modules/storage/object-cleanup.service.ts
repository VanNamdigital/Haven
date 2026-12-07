import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { StorageService } from './storage.service';

type Cleanup = { id: string; area: 'temp' | 'original' | 'processed'; object_key: string; file_id: string | null; reason: string };
@Injectable()
export class ObjectCleanupService {
  constructor(private readonly db: DataSource, private readonly config: ConfigService, private readonly storage: StorageService) {}
  @Interval(60_000)
  async reconcile(): Promise<void> {
    if (!this.config.get<boolean>('app.jobWorkerEnabled')) return;
    // Recover missed queue writes from durable reservation state after a crash.
    await this.db.query(`INSERT INTO object_cleanup_ledger(area,object_key,file_id,reason)
      SELECT 'temp', object_key,file_id,'reservation-reconcile' FROM storage_reservations
      WHERE released_at IS NOT NULL AND status IN ('failed','rejected','expired','promoted','released')
      ON CONFLICT(area,object_key) DO NOTHING`);
    const due: Cleanup[] = await this.db.query(`SELECT id,area,object_key,file_id,reason FROM object_cleanup_ledger
      WHERE status IN ('PENDING','BLOCKED') AND next_attempt_at <= now() ORDER BY next_attempt_at LIMIT 100`);
    for (const task of due) {
      try {
        await this.db.transaction(async manager => {
          // Governance mutations and deletion share the file lock.
          if (task.file_id) await manager.query('SELECT id FROM files WHERE id=$1 FOR UPDATE', [task.file_id]);
          const rows: Cleanup[] = await manager.query(`SELECT * FROM object_cleanup_ledger WHERE id=$1 AND status IN ('PENDING','BLOCKED') AND next_attempt_at <= now() FOR UPDATE SKIP LOCKED`, [task.id]);
          if (!rows.length) return;
          await manager.query('SELECT id FROM storage_reservations WHERE object_key=$1 FOR UPDATE', [task.object_key]);
          const [guard] = await manager.query(`SELECT
            (EXISTS(SELECT 1 FROM file_versions WHERE storage_key=$1)
              OR ($2='processed' AND (EXISTS(SELECT 1 FROM file_derivatives WHERE storage_key=$1)
                OR EXISTS(SELECT 1 FROM esign_envelopes WHERE provider_payload->'signedArtifact'->>'storageKey'=$1)
                OR EXISTS(SELECT 1 FROM plugin_releases WHERE storage_key=$1)
                OR EXISTS(SELECT 1 FROM plugin_release_builds WHERE evidence->>'storageKey'=$1)))) AS referenced,
            EXISTS(SELECT 1 FROM storage_reservations WHERE object_key=$1 AND (expires_at>now() OR (released_at IS NULL AND status IN ('reserved','pending_scan')))) AS reserved,
            EXISTS(SELECT 1 FROM scan_storage_transfers WHERE status IN ('PREPARED','COMMITTED') AND ((source_area=$2 AND source_key=$1) OR (target_area=$2 AND target_key=$1))) AS transferred,
            (EXISTS(SELECT 1 FROM files WHERE id=$3 AND (legal_hold_until>now() OR purge_requested_at IS NOT NULL))
              OR ($2='processed' AND (EXISTS(SELECT 1 FROM esign_envelopes e WHERE e.status IN ('CREATED','SENT','ERROR') AND $1 LIKE 'signed-evidence/'||e.id::text||'/%')
                OR EXISTS(SELECT 1 FROM plugin_release_builds b WHERE b.status='BUILDING' AND b.lease_until>now() AND $1 LIKE 'plugin-builds/'||b.id::text||'/%')))) AS protected`, [task.object_key, task.area, task.file_id]);
          if (guard.referenced && (task.area === 'processed' || task.reason === 'rollback-compensation')) {
            await manager.query("UPDATE object_cleanup_ledger SET status='RETAINED',completed_at=now(),last_error=NULL WHERE id=$1", [task.id]); return;
          }
          if (guard.referenced || guard.reserved || guard.transferred || guard.protected) {
            await manager.query(`UPDATE object_cleanup_ledger SET status='BLOCKED',last_error='Ownership, transfer or governance reference remains active.',next_attempt_at=now()+interval '10 minutes' WHERE id=$1`, [task.id]); return;
          }
          if (task.area === 'temp') await this.storage.deleteTempObject(task.object_key);
          else if (task.area === 'processed') await this.storage.deleteProcessedObject(task.object_key);
          else await this.storage.deleteObject(task.object_key);
          await manager.query(`UPDATE object_cleanup_ledger SET status='DONE',completed_at=now(),last_error=NULL WHERE id=$1`, [task.id]);
        });
      } catch {
        await this.db.query(`UPDATE object_cleanup_ledger SET attempts=attempts+1,last_error='Storage/database cleanup failed; object ownership is retained.',next_attempt_at=now()+interval '5 minutes' WHERE id=$1 AND status IN ('PENDING','BLOCKED')`, [task.id]);
      }
    }
  }
}
