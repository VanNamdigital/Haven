import { MigrationInterface, QueryRunner } from 'typeorm';

export class KeycloakSessionsPreviewPipeline1750000000000 implements MigrationInterface {
  name = 'KeycloakSessionsPreviewPipeline1750000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE user_sessions
      ADD COLUMN IF NOT EXISTS keycloak_session_id varchar(128) NULL;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE user_sessions
      DROP COLUMN IF EXISTS keycloak_session_id;
    `);
  }
}
