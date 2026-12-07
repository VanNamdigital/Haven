import type { MigrationInterface, QueryRunner } from 'typeorm';

export class FileDerivatives2020000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE file_derivatives (
      id varchar(64) PRIMARY KEY, workspace_id uuid NOT NULL, file_id uuid NOT NULL,
      version_id uuid NOT NULL, storage_key varchar(512) NOT NULL UNIQUE,
      size_bytes bigint, expires_at timestamptz NOT NULL
    )`);
    await queryRunner.query('CREATE INDEX ix_file_derivatives_expiry ON file_derivatives (expires_at)');
    await queryRunner.query('CREATE INDEX ix_file_derivatives_version ON file_derivatives (version_id)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE file_derivatives');
  }
}
