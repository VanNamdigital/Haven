import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Dynamic metadata schema tables (Phase 1).
 *
 * Timestamp is 195… because 190… is already taken by CapabilityControlFoundation.
 */
export class CreateMetadataSchemaTables1950000000000 implements MigrationInterface {
  name = 'CreateMetadataSchemaTables1950000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS metadata_schemas (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL,
        preset_binding_id uuid NULL,
        field_key varchar(128) NOT NULL,
        field_label varchar(255) NOT NULL,
        field_type varchar(32) NOT NULL,
        required boolean NOT NULL DEFAULT false,
        config jsonb NOT NULL DEFAULT '{}'::jsonb,
        display_order int NOT NULL DEFAULT 0,
        searchable boolean NOT NULL DEFAULT true,
        ai_hint varchar(512) NULL,
        source varchar(32) NOT NULL DEFAULT 'WORKSPACE',
        deleted_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'uq_metadata_schema_ws_key'
            AND conrelid = 'metadata_schemas'::regclass
        ) THEN
          ALTER TABLE metadata_schemas
          ADD CONSTRAINT uq_metadata_schema_ws_key UNIQUE (workspace_id, field_key);
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_metadata_schemas_workspace
      ON metadata_schemas(workspace_id)
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'fk_metadata_schemas_workspace'
            AND conrelid = 'metadata_schemas'::regclass
        ) THEN
          ALTER TABLE metadata_schemas
          ADD CONSTRAINT fk_metadata_schemas_workspace
          FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS file_metadata_values (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        file_id uuid NOT NULL,
        schema_field_id uuid NOT NULL,
        value_text text NULL,
        value_number numeric NULL,
        value_date timestamptz NULL,
        value_user_id uuid NULL,
        value_json jsonb NULL,
        updated_by uuid NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'uq_file_meta_value'
            AND conrelid = 'file_metadata_values'::regclass
        ) THEN
          ALTER TABLE file_metadata_values
          ADD CONSTRAINT uq_file_meta_value UNIQUE (file_id, schema_field_id);
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_file_metadata_values_file
      ON file_metadata_values(file_id)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_file_metadata_values_schema_field
      ON file_metadata_values(schema_field_id)
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'fk_file_metadata_values_file'
            AND conrelid = 'file_metadata_values'::regclass
        ) THEN
          ALTER TABLE file_metadata_values
          ADD CONSTRAINT fk_file_metadata_values_file
          FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'fk_file_metadata_values_schema_field'
            AND conrelid = 'file_metadata_values'::regclass
        ) THEN
          ALTER TABLE file_metadata_values
          ADD CONSTRAINT fk_file_metadata_values_schema_field
          FOREIGN KEY (schema_field_id) REFERENCES metadata_schemas(id) ON DELETE CASCADE;
        END IF;
      END $$;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS file_metadata_values');
    await queryRunner.query('DROP TABLE IF EXISTS metadata_schemas');
  }
}
