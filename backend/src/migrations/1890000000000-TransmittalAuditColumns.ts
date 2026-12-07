import { MigrationInterface, QueryRunner } from 'typeorm';

export class TransmittalAuditColumns1890000000000 implements MigrationInterface {
  name = 'TransmittalAuditColumns1890000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE file_acls ADD COLUMN IF NOT EXISTS updated_by uuid DEFAULT NULL`);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'fk_file_acls_updated_by'
        ) THEN
          ALTER TABLE file_acls ADD CONSTRAINT fk_file_acls_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;
        END IF;
      END $$;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE file_acls DROP CONSTRAINT IF EXISTS fk_file_acls_updated_by`);
    await queryRunner.query(`ALTER TABLE file_acls DROP COLUMN IF EXISTS updated_by`);
  }
}
