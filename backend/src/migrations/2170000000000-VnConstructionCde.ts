import type { MigrationInterface, QueryRunner } from 'typeorm';
import { VN_CONSTRUCTION_CDE_PRESET } from './data/vn-construction-cde-v2.0.snapshot';

export class VnConstructionCde2170000000000 implements MigrationInterface {
  name = 'VnConstructionCde2170000000000';
  async up(runner: QueryRunner): Promise<void> {
    const preset = VN_CONSTRUCTION_CDE_PRESET;
    await runner.query(
      `INSERT INTO preset_definitions(key,name,description,semver,schema,status,is_system,created_by)
      VALUES($1,$2,$3,$4,$5::jsonb,'PUBLISHED',true,NULL) ON CONFLICT(key,semver) DO NOTHING`,
      [preset.key, preset.name, preset.description, preset.semver, JSON.stringify(preset.schema)],
    );
    // Keep existing bindings/snapshots intact; offer the working version for new projects.
    await runner.query(
      `UPDATE preset_definitions SET status='ARCHIVED'
      WHERE key=$1 AND semver='1.0.0' AND is_system=true AND status='PUBLISHED'`,
      [preset.key],
    );
  }
  async down(): Promise<void> {
    throw new Error(
      'Preserve versioned project templates and bindings; use an explicit reviewed rebind instead of deleting preset history.',
    );
  }
}
