import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnterpriseSecurityFields1720000000000 implements MigrationInterface {
  name = 'EnterpriseSecurityFields1720000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE files
      ADD COLUMN IF NOT EXISTS antivirus_scan_status varchar(24) NOT NULL DEFAULT 'clean',
      ADD COLUMN IF NOT EXISTS antivirus_scan_result varchar(512) NULL,
      ADD COLUMN IF NOT EXISTS antivirus_scan_engine varchar(64) NULL,
      ADD COLUMN IF NOT EXISTS antivirus_scanned_at timestamptz NULL,
      ADD COLUMN IF NOT EXISTS quarantine_storage_key varchar(512) NULL;
    `);

    await queryRunner.query(`
      UPDATE files
      SET antivirus_scan_status = 'clean'
      WHERE antivirus_scan_status IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE files
      DROP COLUMN IF EXISTS quarantine_storage_key,
      DROP COLUMN IF EXISTS antivirus_scanned_at,
      DROP COLUMN IF EXISTS antivirus_scan_engine,
      DROP COLUMN IF EXISTS antivirus_scan_result,
      DROP COLUMN IF EXISTS antivirus_scan_status;
    `);
  }
}
