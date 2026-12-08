import type { MigrationInterface, QueryRunner } from 'typeorm';
import { MULTI_PARTY_PRESETS } from './data/multi-party-cde-v2.1.snapshot';

export class MultiPartyCde2190000000000 implements MigrationInterface {
  name = 'MultiPartyCde2190000000000';
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE project_organizations ADD COLUMN information_role varchar(32)
      CHECK (information_role IN ('APPOINTING_PARTY','LEAD_APPOINTED_PARTY','APPOINTED_PARTY'))`);
    for (const preset of MULTI_PARTY_PRESETS) {
      await runner.query(`INSERT INTO preset_definitions(key,name,description,semver,schema,status,is_system,created_by)
        VALUES($1,$2,$3,$4,$5::jsonb,'PUBLISHED',true,NULL) ON CONFLICT(key,semver) DO NOTHING`,
      [preset.key, preset.name, preset.description, preset.semver, JSON.stringify(preset.schema)]);
      await runner.query(`UPDATE preset_definitions SET status='ARCHIVED' WHERE key=$1 AND semver IN ('1.0.0','1.1.0','2.0.0') AND is_system=true AND status='PUBLISHED'`, [preset.key]);
    }
    // No guessing of existing participants' responsibilities; no changes to bindings/snapshots.
  }
  async down(): Promise<void> { throw new Error('Preserve participant responsibilities and project snapshots; use a reviewed forward migration.'); }
}
