import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Preset engine tables (Phase 2).
 * Timestamp 196… — 195… is CreateMetadataSchemaTables.
 */
export class CreatePresetEngineTables1960000000000 implements MigrationInterface {
  name = 'CreatePresetEngineTables1960000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS preset_definitions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        key varchar(128) NOT NULL,
        name varchar(255) NOT NULL,
        description text NOT NULL DEFAULT '',
        semver varchar(32) NOT NULL,
        schema jsonb NOT NULL,
        status varchar(24) NOT NULL DEFAULT 'DRAFT',
        cloned_from_id uuid NULL,
        is_system boolean NOT NULL DEFAULT false,
        created_by uuid NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'uq_preset_definitions_key_semver'
            AND conrelid = 'preset_definitions'::regclass
        ) THEN
          ALTER TABLE preset_definitions
          ADD CONSTRAINT uq_preset_definitions_key_semver UNIQUE (key, semver);
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_preset_definitions_status
      ON preset_definitions(status)
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS workspace_preset_bindings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL,
        preset_id uuid NOT NULL,
        preset_semver varchar(32) NOT NULL,
        schema_snapshot jsonb NOT NULL,
        overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
        source varchar(32) NOT NULL DEFAULT 'CUSTOM',
        is_active boolean NOT NULL DEFAULT true,
        bound_by uuid NULL,
        bound_at timestamptz NOT NULL DEFAULT now(),
        unbound_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_workspace_preset_bindings_ws_active
      ON workspace_preset_bindings(workspace_id, is_active)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_workspace_preset_bindings_preset
      ON workspace_preset_bindings(preset_id)
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'fk_workspace_preset_bindings_workspace'
        ) THEN
          ALTER TABLE workspace_preset_bindings
          ADD CONSTRAINT fk_workspace_preset_bindings_workspace
          FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'fk_workspace_preset_bindings_preset'
        ) THEN
          ALTER TABLE workspace_preset_bindings
          ADD CONSTRAINT fk_workspace_preset_bindings_preset
          FOREIGN KEY (preset_id) REFERENCES preset_definitions(id) ON DELETE RESTRICT;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'workspaces' AND column_name = 'active_preset_binding_id'
        ) THEN
          ALTER TABLE workspaces
          ADD COLUMN active_preset_binding_id uuid NULL;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'files' AND column_name = 'state_key'
        ) THEN
          ALTER TABLE files
          ADD COLUMN state_key varchar(64) NULL;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'files' AND column_name = 'preset_binding_id'
        ) THEN
          ALTER TABLE files
          ADD COLUMN preset_binding_id uuid NULL;
        END IF;
      END $$;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE files DROP COLUMN IF EXISTS preset_binding_id`);
    await queryRunner.query(`ALTER TABLE files DROP COLUMN IF EXISTS state_key`);
    await queryRunner.query(`ALTER TABLE workspaces DROP COLUMN IF EXISTS active_preset_binding_id`);
    await queryRunner.query(`DROP TABLE IF EXISTS workspace_preset_bindings`);
    await queryRunner.query(`DROP TABLE IF EXISTS preset_definitions`);
  }
}
