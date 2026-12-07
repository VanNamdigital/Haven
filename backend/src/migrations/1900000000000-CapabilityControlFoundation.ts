import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Persistence foundation for the capability-control layer.
 *
 * The statements are intentionally defensive so the migration can safely
 * complete on an upgraded database after a partial manual schema setup, while
 * remaining a no-op when it has already established the expected structure.
 */
export class CapabilityControlFoundation1900000000000 implements MigrationInterface {
  name = 'CapabilityControlFoundation1900000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS capabilities (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        key varchar(64) NOT NULL,
        name varchar(120) NOT NULL,
        category varchar(64) NOT NULL,
        description text NOT NULL DEFAULT '',
        version varchar(32) NOT NULL DEFAULT '1',
        enabled boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_capabilities_key
      ON capabilities(key)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_capabilities_enabled
      ON capabilities(enabled)
    `);

    await queryRunner.query(`
      ALTER TABLE workspaces
      ADD COLUMN IF NOT EXISTS solution_profile_key varchar(64)
    `);
    await queryRunner.query(`
      UPDATE workspaces
      SET solution_profile_key = 'simple_drive'
      WHERE solution_profile_key IS NULL
        OR btrim(solution_profile_key) = ''
    `);
    await queryRunner.query(`
      ALTER TABLE workspaces
      ALTER COLUMN solution_profile_key SET DEFAULT 'simple_drive'
    `);
    await queryRunner.query(`
      ALTER TABLE workspaces
      ALTER COLUMN solution_profile_key SET NOT NULL
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_workspaces_solution_profile_key
      ON workspaces(solution_profile_key)
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS workspace_capabilities (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL,
        capability_id uuid NOT NULL,
        mode varchar(16) NOT NULL DEFAULT 'ACTIVE',
        configuration jsonb NOT NULL DEFAULT '{}'::jsonb,
        source varchar(16) NOT NULL DEFAULT 'PROFILE',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'fk_workspace_capabilities_workspace'
            AND conrelid = 'workspace_capabilities'::regclass
        ) THEN
          ALTER TABLE workspace_capabilities
          ADD CONSTRAINT fk_workspace_capabilities_workspace
          FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;
        END IF;

        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'fk_workspace_capabilities_capability'
            AND conrelid = 'workspace_capabilities'::regclass
        ) THEN
          ALTER TABLE workspace_capabilities
          ADD CONSTRAINT fk_workspace_capabilities_capability
          FOREIGN KEY (capability_id) REFERENCES capabilities(id) ON DELETE RESTRICT;
        END IF;

        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'chk_workspace_capabilities_mode'
            AND conrelid = 'workspace_capabilities'::regclass
        ) THEN
          ALTER TABLE workspace_capabilities
          ADD CONSTRAINT chk_workspace_capabilities_mode
          CHECK (mode IN ('ACTIVE', 'READ_ONLY', 'DISABLED'));
        END IF;

        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'chk_workspace_capabilities_source'
            AND conrelid = 'workspace_capabilities'::regclass
        ) THEN
          ALTER TABLE workspace_capabilities
          ADD CONSTRAINT chk_workspace_capabilities_source
          CHECK (source IN ('PROFILE', 'OVERRIDE'));
        END IF;
      END $$;
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_workspace_capabilities_workspace_capability
      ON workspace_capabilities(workspace_id, capability_id)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_workspace_capabilities_workspace_mode
      ON workspace_capabilities(workspace_id, mode)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_workspace_capabilities_capability
      ON workspace_capabilities(capability_id)
    `);

    await queryRunner.query(`
      INSERT INTO capabilities (key, name, category, description, version, enabled)
      VALUES
        ('files', 'Files', 'drive', 'Core Drive files, folders, uploads, and version history.', '1', true),
        ('sharing', 'Sharing', 'drive', 'Workspace file and folder sharing controls.', '1', true),
        ('search', 'Search', 'platform', 'Workspace search and discovery.', '1', true),
        ('metadata', 'Metadata', 'business', 'Business metadata schemas and values.', '1', true),
        ('workflow', 'Workflow', 'business', 'Document workflow templates and instances.', '1', true),
        ('approval', 'Approval', 'business', 'Approval actions and decisions.', '1', true),
        ('review', 'Review', 'business', 'Review assignments and outcomes.', '1', true),
        ('transmittal', 'Transmittal', 'business', 'Controlled document transmittals.', '1', true),
        ('tasks', 'Tasks', 'business', 'Workspace task management.', '1', true),
        ('issues', 'Issues', 'business', 'Workspace issue tracking.', '1', true),
        ('handover', 'Handover', 'business', 'Handover packages and deliverables.', '1', true)
      ON CONFLICT (key) DO UPDATE
      SET
        name = EXCLUDED.name,
        category = EXCLUDED.category,
        description = EXCLUDED.description,
        version = EXCLUDED.version,
        updated_at = now()
      WHERE capabilities.name IS DISTINCT FROM EXCLUDED.name
        OR capabilities.category IS DISTINCT FROM EXCLUDED.category
        OR capabilities.description IS DISTINCT FROM EXCLUDED.description
        OR capabilities.version IS DISTINCT FROM EXCLUDED.version
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Profile overrides are business configuration. Refuse a schema rollback
    // until an operator has intentionally removed or migrated that state.
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM workspace_capabilities LIMIT 1) THEN
          RAISE EXCEPTION
            'Cannot revert capability control while workspace capability overrides exist';
        END IF;

        IF EXISTS (
          SELECT 1
          FROM workspaces
          WHERE solution_profile_key IS DISTINCT FROM 'simple_drive'
          LIMIT 1
        ) THEN
          RAISE EXCEPTION
            'Cannot revert capability control while non-default solution profiles exist';
        END IF;
      END $$;
    `);
    await queryRunner.query('DROP TABLE IF EXISTS workspace_capabilities');
    await queryRunner.query('DROP TABLE IF EXISTS capabilities');
    await queryRunner.query('DROP INDEX IF EXISTS idx_workspaces_solution_profile_key');
    await queryRunner.query('ALTER TABLE workspaces DROP COLUMN IF EXISTS solution_profile_key');
  }
}
