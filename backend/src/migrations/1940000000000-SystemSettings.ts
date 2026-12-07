import { MigrationInterface, QueryRunner } from 'typeorm';

/** Stores system-wide admin policy values used by AdminPolicyService. */
export class SystemSettings1940000000000 implements MigrationInterface {
  name = 'SystemSettings1940000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS system_settings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        key varchar(128) NOT NULL,
        value jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_system_settings_key
      ON system_settings(key)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const rows: Array<{ count: string }> = await queryRunner.query(
      `SELECT count(*)::text AS count FROM system_settings`,
    );
    if (Number(rows[0]?.count ?? 0) > 0) {
      throw new Error('Cannot remove system settings while policy data exists.');
    }
    await queryRunner.query('DROP TABLE IF EXISTS system_settings');
  }
}
