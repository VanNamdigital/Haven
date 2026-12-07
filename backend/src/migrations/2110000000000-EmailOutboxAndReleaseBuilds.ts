import type { MigrationInterface, QueryRunner } from 'typeorm';
export class EmailOutboxAndReleaseBuilds2110000000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE email_outbox (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payload jsonb NOT NULL,
      status varchar(16) NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','BLOCKED','FAILED','SENT')),
      attempts integer NOT NULL DEFAULT 0, next_attempt_at timestamptz NOT NULL DEFAULT now(),
      last_error varchar(256) NULL, created_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz NULL
    ); CREATE INDEX idx_email_outbox_due ON email_outbox(status,next_attempt_at);
    ALTER TABLE scan_storage_transfers ADD COLUMN target_purged_at timestamptz NULL;
    CREATE TABLE plugin_release_builds (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), candidate_id uuid NOT NULL REFERENCES plugin_releases(id) ON DELETE RESTRICT,
      revision char(40) NOT NULL, status varchar(16) NOT NULL DEFAULT 'QUEUED' CHECK(status IN ('QUEUED','BUILDING','BUILT','FAILED')),
      requested_by uuid NOT NULL, claimed_by uuid NULL, lease_token uuid NULL, lease_until timestamptz NULL,
      evidence jsonb NULL, error varchar(1000) NULL, created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz NULL
    ); CREATE INDEX idx_plugin_build_queue ON plugin_release_builds(status,created_at);`);
  }
  async down(): Promise<void> { throw new Error('Preserve outbox and release evidence before rollback.'); }
}
