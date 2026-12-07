import { MigrationInterface, QueryRunner } from 'typeorm';

export class ModelProgressTracking1840000000000 implements MigrationInterface {
  name = 'ModelProgressTracking1840000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS model_object_sets (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL,
        file_id uuid NOT NULL,
        file_version_id uuid NULL,
        name varchar(180) NOT NULL,
        description text NOT NULL DEFAULT '',
        object_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
        filter_json jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_model_object_sets_workspace
          FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
        CONSTRAINT fk_model_object_sets_file
          FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE,
        CONSTRAINT fk_model_object_sets_file_version
          FOREIGN KEY (file_version_id) REFERENCES file_versions(id) ON DELETE SET NULL,
        CONSTRAINT fk_model_object_sets_created_by
          FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS model_progress_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL,
        file_id uuid NOT NULL,
        file_version_id uuid NULL,
        object_set_id uuid NOT NULL,
        status varchar(32) NOT NULL,
        effective_date timestamptz NOT NULL,
        planned_start timestamptz NULL,
        planned_end timestamptz NULL,
        actual_start timestamptz NULL,
        actual_end timestamptz NULL,
        percent_complete numeric(5, 2) NULL,
        weight numeric(12, 2) NOT NULL DEFAULT 1,
        note text NOT NULL DEFAULT '',
        created_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_model_progress_events_workspace
          FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
        CONSTRAINT fk_model_progress_events_file
          FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE,
        CONSTRAINT fk_model_progress_events_file_version
          FOREIGN KEY (file_version_id) REFERENCES file_versions(id) ON DELETE SET NULL,
        CONSTRAINT fk_model_progress_events_object_set
          FOREIGN KEY (object_set_id) REFERENCES model_object_sets(id) ON DELETE CASCADE,
        CONSTRAINT fk_model_progress_events_created_by
          FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS model_progress_snapshots (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL,
        file_id uuid NOT NULL,
        file_version_id uuid NULL,
        snapshot_date timestamptz NOT NULL,
        completed_percent numeric(5, 2) NOT NULL DEFAULT 0,
        object_count integer NOT NULL DEFAULT 0,
        status_counts_json jsonb NOT NULL DEFAULT '{}'::jsonb,
        generated_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_model_progress_snapshots_workspace
          FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
        CONSTRAINT fk_model_progress_snapshots_file
          FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE,
        CONSTRAINT fk_model_progress_snapshots_file_version
          FOREIGN KEY (file_version_id) REFERENCES file_versions(id) ON DELETE SET NULL,
        CONSTRAINT fk_model_progress_snapshots_generated_by
          FOREIGN KEY (generated_by) REFERENCES users(id) ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_model_object_sets_file
      ON model_object_sets(workspace_id, file_id)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_model_object_sets_version
      ON model_object_sets(workspace_id, file_version_id)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_model_progress_events_file_date
      ON model_progress_events(workspace_id, file_id, effective_date)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_model_progress_events_object_set_date
      ON model_progress_events(object_set_id, effective_date)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_model_progress_snapshots_file_date
      ON model_progress_snapshots(workspace_id, file_id, snapshot_date)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS idx_model_progress_snapshots_file_date');
    await queryRunner.query('DROP INDEX IF EXISTS idx_model_progress_events_object_set_date');
    await queryRunner.query('DROP INDEX IF EXISTS idx_model_progress_events_file_date');
    await queryRunner.query('DROP INDEX IF EXISTS idx_model_object_sets_version');
    await queryRunner.query('DROP INDEX IF EXISTS idx_model_object_sets_file');
    await queryRunner.query('DROP TABLE IF EXISTS model_progress_snapshots');
    await queryRunner.query('DROP TABLE IF EXISTS model_progress_events');
    await queryRunner.query('DROP TABLE IF EXISTS model_object_sets');
  }
}
