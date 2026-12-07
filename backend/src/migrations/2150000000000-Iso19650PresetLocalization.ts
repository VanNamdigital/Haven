import type { MigrationInterface, QueryRunner } from 'typeorm';
import { ISO_19650_CDE_LOCALIZATION } from './data/iso-19650-cde-v2.0-i18n.snapshot';

/** Add presentation translations without changing contractual workspace snapshots. */
export class Iso19650PresetLocalization2150000000000 implements MigrationInterface {
  name = 'Iso19650PresetLocalization2150000000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `UPDATE preset_definitions
       SET schema = jsonb_set(schema, '{i18n}',
         $1::jsonb || COALESCE(schema->'i18n', '{}'::jsonb) ||
         jsonb_build_object('entries', ($1::jsonb->'entries') || COALESCE(schema->'i18n'->'entries', '{}'::jsonb)), true)
       WHERE key = 'iso_19650_cde' AND semver = '2.0.0' AND is_system = true`,
      [JSON.stringify(ISO_19650_CDE_LOCALIZATION)],
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `UPDATE preset_definitions SET schema = schema - 'i18n'
       WHERE key = 'iso_19650_cde' AND semver = '2.0.0' AND is_system = true
         AND schema->'i18n' = $1::jsonb`,
      [JSON.stringify(ISO_19650_CDE_LOCALIZATION)],
    );
  }
}
