import { MigrationInterface, QueryRunner } from 'typeorm';
import { SIMPLE_DRIVE_PRESET } from '../modules/platform/presets/seed/simple-drive.seed';
import { ISO_19650_CDE_PRESET } from './data/iso-19650-cde-v1.1.snapshot';
import { VN_CONSTRUCTION_QD258_PRESET } from '../modules/platform/presets/seed/vn-construction-qd258.seed';

const SEEDS = [SIMPLE_DRIVE_PRESET, ISO_19650_CDE_PRESET, VN_CONSTRUCTION_QD258_PRESET];

/**
 * Idempotent seed of the three demonstration packs.
 * These are data, not a closed catalog — orgs can import unlimited custom packs.
 */
export class SeedDefaultPresets1970000000000 implements MigrationInterface {
  name = 'SeedDefaultPresets1970000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const seed of SEEDS) {
      await queryRunner.query(
        `
        INSERT INTO preset_definitions (key, name, description, semver, schema, status, is_system, created_by)
        SELECT $1::varchar, $2::varchar, $3::text, $4::varchar, $5::jsonb, 'PUBLISHED'::varchar, true, NULL
        WHERE NOT EXISTS (
          SELECT 1 FROM preset_definitions
          WHERE key = $1::varchar AND semver = $4::varchar
        )
        `,
        [seed.key, seed.name, seed.description, seed.semver, JSON.stringify(seed.schema)],
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const seed of SEEDS) {
      await queryRunner.query(
        `DELETE FROM preset_definitions WHERE is_system = true AND key = $1::varchar`,
        [seed.key],
      );
    }
  }
}
