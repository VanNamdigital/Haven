import type { MigrationInterface, QueryRunner } from 'typeorm';
export class ObjectCleanupLedger2100000000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE object_cleanup_ledger (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), area varchar(16) NOT NULL CHECK(area IN ('temp','original','processed')),
      object_key varchar(512) NOT NULL, file_id uuid NULL, reason varchar(128) NOT NULL,
      status varchar(16) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','BLOCKED','RETAINED','DONE')),
      attempts integer NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(),
      last_error varchar(256) NULL, created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz NULL,
      UNIQUE(area,object_key)
    )`);
    await runner.query('CREATE INDEX idx_object_cleanup_due ON object_cleanup_ledger(status,next_attempt_at)');
  }
  async down(): Promise<void> { throw new Error('Preserve cleanup ownership records before rollback.'); }
}
