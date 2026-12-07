import type { MigrationInterface, QueryRunner } from 'typeorm';

export class VersionRetentionCleanup2040000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE file_versions ADD COLUMN retention_requested_at timestamptz NULL');
    await queryRunner.query(`CREATE TABLE version_retention_cleanups (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      file_id uuid NOT NULL REFERENCES files(id) ON DELETE RESTRICT,
      version_id uuid NOT NULL UNIQUE,
      workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT,
      pool_owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      storage_key varchar(512) NOT NULL UNIQUE,
      size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
      attempts integer NOT NULL DEFAULT 0,
      last_error text NULL,
      next_attempt_at timestamptz NOT NULL DEFAULT now(),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    await queryRunner.query('CREATE INDEX idx_version_retention_retry ON version_retention_cleanups(next_attempt_at)');
  }

  async down(): Promise<void> {
    throw new Error('Version retention cleanup rollback requires an explicit recovery plan; pending deletion intents must be preserved.');
  }
}
