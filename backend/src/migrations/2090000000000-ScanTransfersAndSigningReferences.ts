import type { MigrationInterface, QueryRunner } from 'typeorm';
export class ScanTransfersAndSigningReferences2090000000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE scan_storage_transfers (
      id uuid PRIMARY KEY, file_id uuid NOT NULL, version_id uuid NOT NULL, workspace_id uuid NOT NULL,
      source_area varchar(16) NOT NULL CHECK(source_area IN ('temp','original')),
      target_area varchar(16) NOT NULL CHECK(target_area IN ('original','quarantine')),
      source_key varchar(512) NOT NULL, target_key varchar(512) NOT NULL, size_bytes bigint NOT NULL CHECK(size_bytes >= 0), source_version jsonb NOT NULL,
      status varchar(16) NOT NULL CHECK(status IN ('PREPARED','COMMITTED','CLEANED')),
      attempts integer NOT NULL DEFAULT 0, last_error text NULL, created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query('CREATE INDEX idx_scan_transfer_file_status ON scan_storage_transfers(file_id,status)');
    await runner.query('ALTER TABLE approval_workflow_instances ADD COLUMN pinned_file_version_id uuid NULL REFERENCES file_versions(id) ON DELETE RESTRICT');
    // Existing historical data is retained; validation is an explicit deployment step.
    await runner.query('ALTER TABLE esign_envelopes ADD CONSTRAINT fk_esign_immutable_version FOREIGN KEY(file_version_id) REFERENCES file_versions(id) ON DELETE RESTRICT NOT VALID');
  }
  async down(): Promise<void> { throw new Error('Preserve scan transfer intents and signing references before rollback.'); }
}
