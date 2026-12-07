import type { MigrationInterface, QueryRunner } from 'typeorm';

export class QuarantineCleanup2050000000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Do not infer accounting for historical infected versions. Ambiguous cases
    // require reconciliation before physical deletion is allowed.
    await runner.query('ALTER TABLE file_versions ADD COLUMN quota_released_at timestamptz NULL');
    await runner.query(`CREATE TABLE quarantine_cleanups (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      file_id uuid NOT NULL UNIQUE,
      workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT,
      pool_owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      requested_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      objects jsonb NOT NULL CHECK (jsonb_typeof(objects) = 'array'),
      release_bytes bigint NOT NULL CHECK (release_bytes >= 0),
      attempts integer NOT NULL DEFAULT 0,
      last_error text NULL,
      next_attempt_at timestamptz NOT NULL DEFAULT now(),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query('CREATE INDEX idx_quarantine_cleanup_retry ON quarantine_cleanups(next_attempt_at)');
  }
  async down(): Promise<void> {
    throw new Error('Quarantine cleanup rollback requires a recovery plan preserving pending deletion intents.');
  }
}
