import type { MigrationInterface, QueryRunner } from 'typeorm';

export class WatermarkDeliveryIdentity2070000000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE file_derivatives ADD COLUMN issued_at timestamptz NULL, ADD COLUMN rendered_text text NULL');
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE file_derivatives DROP COLUMN rendered_text, DROP COLUMN issued_at');
  }
}
