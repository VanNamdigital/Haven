import { MigrationInterface, QueryRunner } from 'typeorm';

export class WorkflowStepInstanceVersion1810000000000 implements MigrationInterface {
  name = 'WorkflowStepInstanceVersion1810000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE workflow_step_instances
      ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE workflow_step_instances
      DROP COLUMN IF EXISTS version
    `);
  }
}
