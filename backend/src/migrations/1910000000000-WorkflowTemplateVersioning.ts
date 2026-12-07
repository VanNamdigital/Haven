import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Publishes immutable workflow-template definitions and binds every instance
 * to the definition that started it. Existing templates become version 1.
 */
export class WorkflowTemplateVersioning1910000000000 implements MigrationInterface {
  name = 'WorkflowTemplateVersioning1910000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE workflow_templates
      ADD COLUMN IF NOT EXISTS current_version integer NOT NULL DEFAULT 1
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS workflow_template_versions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workflow_template_id uuid NOT NULL,
        version_number integer NOT NULL,
        snapshot jsonb NOT NULL,
        created_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'fk_workflow_template_versions_template'
            AND conrelid = 'workflow_template_versions'::regclass
        ) THEN
          ALTER TABLE workflow_template_versions
          ADD CONSTRAINT fk_workflow_template_versions_template
          FOREIGN KEY (workflow_template_id) REFERENCES workflow_templates(id) ON DELETE CASCADE;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'fk_workflow_template_versions_created_by'
            AND conrelid = 'workflow_template_versions'::regclass
        ) THEN
          ALTER TABLE workflow_template_versions
          ADD CONSTRAINT fk_workflow_template_versions_created_by
          FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT;
        END IF;
      END $$;
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_template_versions_template_number
      ON workflow_template_versions(workflow_template_id, version_number)
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_workflow_template_versions_template_created
      ON workflow_template_versions(workflow_template_id, created_at)
    `);

    // Backfill one best-available snapshot for every existing template. A
    // historic instance predating this migration keeps the definition that
    // existed at upgrade time; no prior snapshot data was stored before M5.
    await queryRunner.query(`
      INSERT INTO workflow_template_versions (
        workflow_template_id,
        version_number,
        snapshot,
        created_by,
        created_at
      )
      SELECT
        template.id,
        template.current_version,
        jsonb_build_object(
          'schemaVersion', 1,
          'template', jsonb_build_object(
            'id', template.id,
            'versionNumber', template.current_version,
            'name', template.name,
            'description', template.description,
            'documentType', template.document_type
          ),
          'steps', COALESCE(
            (
              SELECT jsonb_agg(
                jsonb_build_object(
                  'workflowStepId', step.id,
                  'stepOrder', step.step_order,
                  'name', step.name,
                  'description', step.description,
                  'approvalMode', step.approval_mode,
                  'assigneeType', step.assignee_type,
                  'assigneeValue', step.assignee_value,
                  'deadlineHours', step.deadline_hours,
                  'allowReject', step.allow_reject,
                  'allowRequestChanges', step.allow_request_changes,
                  'allowDelegate', step.allow_delegate
                )
                ORDER BY step.step_order
              )
              FROM workflow_steps step
              WHERE step.workflow_template_id = template.id
            ),
            '[]'::jsonb
          )
        ),
        template.created_by,
        template.created_at
      FROM workflow_templates template
      ON CONFLICT (workflow_template_id, version_number) DO NOTHING
    `);

    await queryRunner.query(`
      ALTER TABLE workflow_instances
      ADD COLUMN IF NOT EXISTS workflow_template_version_id uuid NULL
    `);
    await queryRunner.query(`
      UPDATE workflow_instances instance
      SET workflow_template_version_id = version.id
      FROM workflow_template_versions version
      WHERE instance.workflow_template_version_id IS NULL
        AND version.workflow_template_id = instance.workflow_template_id
        AND version.version_number = 1
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'fk_workflow_instances_template_version'
            AND conrelid = 'workflow_instances'::regclass
        ) THEN
          ALTER TABLE workflow_instances
          ADD CONSTRAINT fk_workflow_instances_template_version
          FOREIGN KEY (workflow_template_version_id)
          REFERENCES workflow_template_versions(id) ON DELETE RESTRICT;
        END IF;
      END $$;
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_workflow_instances_template_version
      ON workflow_instances(workflow_template_version_id)
    `);

    // Existing step-instance rows point to mutable live definitions. The
    // immutable snapshot above becomes authoritative, so later template edits
    // may safely replace those rows without rewriting old instances.
    await queryRunner.query(`
      ALTER TABLE workflow_step_instances
      ALTER COLUMN workflow_step_id DROP NOT NULL
    `);
    await queryRunner.query(`
      DO $$
      DECLARE
        constraint_name text;
      BEGIN
        FOR constraint_name IN
          SELECT constraint_entry.conname
          FROM pg_constraint constraint_entry
          WHERE constraint_entry.conrelid = 'workflow_step_instances'::regclass
            AND constraint_entry.contype = 'f'
            AND constraint_entry.confrelid = 'workflow_steps'::regclass
        LOOP
          EXECUTE format('ALTER TABLE workflow_step_instances DROP CONSTRAINT %I', constraint_name);
        END LOOP;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'fk_workflow_step_instances_workflow_step'
            AND conrelid = 'workflow_step_instances'::regclass
        ) THEN
          ALTER TABLE workflow_step_instances
          ADD CONSTRAINT fk_workflow_step_instances_workflow_step
          FOREIGN KEY (workflow_step_id) REFERENCES workflow_steps(id) ON DELETE SET NULL;
        END IF;
      END $$;
    `);

    // The trigger makes persistence append-only even if a future code path
    // accidentally calls repository.save on an existing version row.
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION prevent_workflow_template_version_update()
      RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'workflow_template_versions are immutable';
      END;
      $$ LANGUAGE plpgsql
    `);
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS workflow_template_versions_prevent_update
      ON workflow_template_versions
    `);
    await queryRunner.query(`
      CREATE TRIGGER workflow_template_versions_prevent_update
      BEFORE UPDATE ON workflow_template_versions
      FOR EACH ROW EXECUTE FUNCTION prevent_workflow_template_version_update()
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // This migration snapshots definitions specifically to preserve historical
    // workflow behavior. Dropping that data after it has been used would be a
    // destructive rollback, so fail closed instead of silently orphaning an
    // instance or weakening the old step-instance invariant.
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM workflow_template_versions LIMIT 1) THEN
          RAISE EXCEPTION
            'Cannot revert workflow template versioning while template version data exists';
        END IF;

        IF EXISTS (
          SELECT 1
          FROM workflow_instances
          WHERE workflow_template_version_id IS NOT NULL
          LIMIT 1
        ) THEN
          RAISE EXCEPTION
            'Cannot revert workflow template versioning while instances reference a template version';
        END IF;

        IF EXISTS (
          SELECT 1
          FROM workflow_step_instances
          WHERE workflow_step_id IS NULL
          LIMIT 1
        ) THEN
          RAISE EXCEPTION
            'Cannot revert workflow template versioning while step instances have detached workflow steps';
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS workflow_template_versions_prevent_update
      ON workflow_template_versions
    `);
    await queryRunner.query('DROP FUNCTION IF EXISTS prevent_workflow_template_version_update()');

    await queryRunner.query(`
      DO $$
      DECLARE
        constraint_name text;
      BEGIN
        FOR constraint_name IN
          SELECT constraint_entry.conname
          FROM pg_constraint constraint_entry
          WHERE constraint_entry.conrelid = 'workflow_step_instances'::regclass
            AND constraint_entry.contype = 'f'
            AND constraint_entry.confrelid = 'workflow_steps'::regclass
        LOOP
          EXECUTE format('ALTER TABLE workflow_step_instances DROP CONSTRAINT %I', constraint_name);
        END LOOP;

        ALTER TABLE workflow_step_instances
        ALTER COLUMN workflow_step_id SET NOT NULL;

        ALTER TABLE workflow_step_instances
        ADD CONSTRAINT workflow_step_instances_workflow_step_id_fkey
        FOREIGN KEY (workflow_step_id) REFERENCES workflow_steps(id) ON DELETE RESTRICT;
      END $$;
    `);

    await queryRunner.query('DROP INDEX IF EXISTS idx_workflow_instances_template_version');
    await queryRunner.query(
      'ALTER TABLE workflow_instances DROP CONSTRAINT IF EXISTS fk_workflow_instances_template_version',
    );
    await queryRunner.query(
      'ALTER TABLE workflow_instances DROP COLUMN IF EXISTS workflow_template_version_id',
    );
    await queryRunner.query('DROP TABLE IF EXISTS workflow_template_versions');
    await queryRunner.query('ALTER TABLE workflow_templates DROP COLUMN IF EXISTS current_version');
  }
}
