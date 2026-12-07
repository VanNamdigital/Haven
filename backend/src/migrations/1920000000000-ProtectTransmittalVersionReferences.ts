import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProtectTransmittalVersionReferences1920000000000 implements MigrationInterface {
  name = 'ProtectTransmittalVersionReferences1920000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE transmittal_documents DROP CONSTRAINT fk_transmittal_docs_file_version');
    await queryRunner.query(`ALTER TABLE transmittal_documents
      ADD CONSTRAINT fk_transmittal_docs_file_version FOREIGN KEY (file_version_id)
      REFERENCES file_versions(id) ON DELETE RESTRICT`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM transmittal_documents WHERE file_version_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Cannot remove version protection while transmittal version references exist';
      END IF;
    END $$`);
    await queryRunner.query('ALTER TABLE transmittal_documents DROP CONSTRAINT fk_transmittal_docs_file_version');
    await queryRunner.query(`ALTER TABLE transmittal_documents
      ADD CONSTRAINT fk_transmittal_docs_file_version FOREIGN KEY (file_version_id)
      REFERENCES file_versions(id) ON DELETE SET NULL`);
  }
}
