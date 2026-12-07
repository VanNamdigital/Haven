import type { MigrationInterface, QueryRunner } from 'typeorm';
export class PluginReleaseCandidates2080000000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE plugin_releases (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), plugin_id varchar(128) NOT NULL,
      version varchar(64) NOT NULL, sha256 varchar(64) NOT NULL UNIQUE,
      status varchar(32) NOT NULL CHECK (status IN ('VALIDATED','APPROVED','REJECTED')),
      storage_key varchar(512) NOT NULL, uploaded_by uuid NOT NULL,
      reviewed_by uuid NULL, manifest jsonb NOT NULL, validation jsonb NOT NULL,
      review text NULL, created_at timestamptz NOT NULL DEFAULT now()
    )`);
  }
  async down(): Promise<void> { throw new Error('Preserve plugin release history before rollback.'); }
}
