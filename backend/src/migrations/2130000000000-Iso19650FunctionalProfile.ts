import { MigrationInterface, QueryRunner } from 'typeorm';
import { ISO_19650_CDE_PRESET } from './data/iso-19650-cde-v2.0.snapshot';

/** Publish the new profile; existing bindings retain their contractual snapshot. */
export class Iso19650FunctionalProfile2130000000000 implements MigrationInterface {
  name = 'Iso19650FunctionalProfile2130000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    const preset = ISO_19650_CDE_PRESET;
    await queryRunner.query(
      `INSERT INTO preset_definitions (key, name, description, semver, schema, status, is_system, created_by)
       VALUES ($1, $2, $3, $4, $5::jsonb, 'PUBLISHED', true, NULL)
       ON CONFLICT (key, semver) DO NOTHING`,
      [preset.key, preset.name, preset.description, preset.semver, JSON.stringify(preset.schema)],
    );
    await queryRunner.query(
      `UPDATE preset_definitions SET status = 'ARCHIVED'
       WHERE key = $1 AND semver IN ('1.0.0', '1.1.0') AND is_system = true AND status = 'PUBLISHED'`,
      [preset.key],
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Preserve bound snapshots and approval evidence during rollback.
    await queryRunner.query(
      `UPDATE preset_definitions SET status = 'ARCHIVED'
       WHERE key = $1 AND semver = $2 AND is_system = true`,
      [ISO_19650_CDE_PRESET.key, ISO_19650_CDE_PRESET.semver],
    );
    await queryRunner.query(
      `UPDATE preset_definitions SET status = 'PUBLISHED'
       WHERE key = $1 AND semver = '1.1.0' AND is_system = true AND status = 'ARCHIVED'`,
      [ISO_19650_CDE_PRESET.key],
    );
  }
}
