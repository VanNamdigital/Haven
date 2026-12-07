import { MigrationInterface, QueryRunner } from 'typeorm';

export class TaskWorkflowEngines1790000000000 implements MigrationInterface {
  name = 'TaskWorkflowEngines1790000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE file_versions
      ADD COLUMN IF NOT EXISTS status varchar(32) NOT NULL DEFAULT 'draft';
    `);
    await queryRunner.query(`
      ALTER TABLE issues
      ADD COLUMN IF NOT EXISTS severity varchar(16) NULL,
      ADD COLUMN IF NOT EXISTS issue_category varchar(32) NULL,
      ADD COLUMN IF NOT EXISTS root_cause text NULL,
      ADD COLUMN IF NOT EXISTS resolution_note text NULL,
      ADD COLUMN IF NOT EXISTS due_date timestamptz NULL;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS task_boards (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name varchar(255) NOT NULL,
        description text NOT NULL DEFAULT '',
        created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_task_boards_workspace ON task_boards(workspace_id)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS task_columns (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        board_id uuid NOT NULL REFERENCES task_boards(id) ON DELETE CASCADE,
        name varchar(120) NOT NULL,
        "order" integer NOT NULL DEFAULT 0,
        mapped_status varchar(32) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_task_columns_board_order ON task_columns(board_id, "order")');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS workflow_templates (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name varchar(255) NOT NULL,
        description text NOT NULL DEFAULT '',
        document_type varchar(120) NULL,
        is_active boolean NOT NULL DEFAULT true,
        created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_workflow_templates_workspace_active ON workflow_templates(workspace_id, is_active)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS workflow_steps (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workflow_template_id uuid NOT NULL REFERENCES workflow_templates(id) ON DELETE CASCADE,
        step_order integer NOT NULL,
        name varchar(160) NOT NULL,
        description text NOT NULL DEFAULT '',
        approval_mode varchar(32) NOT NULL DEFAULT 'single',
        assignee_type varchar(32) NOT NULL DEFAULT 'user',
        assignee_value varchar(255) NOT NULL,
        deadline_hours integer NULL,
        allow_reject boolean NOT NULL DEFAULT true,
        allow_request_changes boolean NOT NULL DEFAULT true,
        allow_delegate boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_workflow_steps_template_order UNIQUE(workflow_template_id, step_order)
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_workflow_steps_template_order ON workflow_steps(workflow_template_id, step_order)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS workflow_instances (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workflow_template_id uuid NOT NULL REFERENCES workflow_templates(id) ON DELETE RESTRICT,
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        file_id uuid NOT NULL REFERENCES files(id) ON DELETE RESTRICT,
        file_version_id uuid NOT NULL REFERENCES file_versions(id) ON DELETE RESTRICT,
        status varchar(32) NOT NULL DEFAULT 'draft',
        current_step_order integer NULL,
        started_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        started_at timestamptz NULL,
        completed_at timestamptz NULL,
        cancelled_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_workflow_instances_workspace_status ON workflow_instances(workspace_id, status)');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_workflow_instances_file_version ON workflow_instances(file_id, file_version_id)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS workflow_step_instances (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workflow_instance_id uuid NOT NULL REFERENCES workflow_instances(id) ON DELETE CASCADE,
        workflow_step_id uuid NOT NULL REFERENCES workflow_steps(id) ON DELETE RESTRICT,
        step_order integer NOT NULL,
        name varchar(160) NOT NULL,
        status varchar(32) NOT NULL DEFAULT 'pending',
        assignee_id uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        started_at timestamptz NULL,
        completed_at timestamptz NULL,
        due_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_workflow_step_instances_instance_order ON workflow_step_instances(workflow_instance_id, step_order)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS tasks (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        project_id uuid NULL,
        board_id uuid NULL REFERENCES task_boards(id) ON DELETE SET NULL,
        title varchar(255) NOT NULL,
        description text NOT NULL DEFAULT '',
        task_type varchar(32) NOT NULL DEFAULT 'general',
        status varchar(32) NOT NULL DEFAULT 'todo',
        priority varchar(16) NOT NULL DEFAULT 'normal',
        assignee_id uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        reporter_id uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        due_date timestamptz NULL,
        started_at timestamptz NULL,
        completed_at timestamptz NULL,
        related_file_id uuid NULL REFERENCES files(id) ON DELETE SET NULL,
        related_file_version_id uuid NULL REFERENCES file_versions(id) ON DELETE SET NULL,
        related_workflow_instance_id uuid NULL REFERENCES workflow_instances(id) ON DELETE SET NULL,
        related_workflow_step_id uuid NULL REFERENCES workflow_step_instances(id) ON DELETE SET NULL,
        severity varchar(16) NULL,
        issue_category varchar(32) NULL,
        root_cause text NULL,
        resolution_note text NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_tasks_workspace_status ON tasks(workspace_id, status)');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_tasks_workspace_assignee ON tasks(workspace_id, assignee_id)');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_tasks_workspace_due ON tasks(workspace_id, due_date)');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_tasks_file ON tasks(related_file_id)');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_tasks_workflow_instance ON tasks(related_workflow_instance_id)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS task_comments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        comment text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_task_comments_task_created ON task_comments(task_id, created_at)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS task_attachments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        file_id uuid NOT NULL REFERENCES files(id) ON DELETE RESTRICT,
        file_version_id uuid NULL REFERENCES file_versions(id) ON DELETE SET NULL,
        created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_task_attachments_task ON task_attachments(task_id)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS task_activity_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        actor_id uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        action varchar(120) NOT NULL,
        old_value jsonb NULL,
        new_value jsonb NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_task_activity_logs_task_created ON task_activity_logs(task_id, created_at)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS approval_actions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workflow_instance_id uuid NOT NULL REFERENCES workflow_instances(id) ON DELETE CASCADE,
        step_instance_id uuid NULL REFERENCES workflow_step_instances(id) ON DELETE SET NULL,
        actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        action varchar(32) NOT NULL,
        comment text NULL,
        metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_approval_actions_instance_created ON approval_actions(workflow_instance_id, created_at)');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS approval_actions');
    await queryRunner.query('DROP TABLE IF EXISTS task_activity_logs');
    await queryRunner.query('DROP TABLE IF EXISTS task_attachments');
    await queryRunner.query('DROP TABLE IF EXISTS task_comments');
    await queryRunner.query('DROP TABLE IF EXISTS tasks');
    await queryRunner.query('DROP TABLE IF EXISTS workflow_step_instances');
    await queryRunner.query('DROP TABLE IF EXISTS workflow_instances');
    await queryRunner.query('DROP TABLE IF EXISTS workflow_steps');
    await queryRunner.query('DROP TABLE IF EXISTS workflow_templates');
    await queryRunner.query('DROP TABLE IF EXISTS task_columns');
    await queryRunner.query('DROP TABLE IF EXISTS task_boards');
    await queryRunner.query(`
      ALTER TABLE issues
      DROP COLUMN IF EXISTS due_date,
      DROP COLUMN IF EXISTS resolution_note,
      DROP COLUMN IF EXISTS root_cause,
      DROP COLUMN IF EXISTS issue_category,
      DROP COLUMN IF EXISTS severity;
    `);
    await queryRunner.query('ALTER TABLE file_versions DROP COLUMN IF EXISTS status');
  }
}
