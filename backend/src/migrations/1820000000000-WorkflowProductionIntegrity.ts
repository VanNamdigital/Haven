import { MigrationInterface, QueryRunner } from 'typeorm';

export class WorkflowProductionIntegrity1820000000000 implements MigrationInterface {
  name = 'WorkflowProductionIntegrity1820000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_workflow_instances_active_file_version
      ON workflow_instances(file_version_id)
      WHERE status IN ('running', 'waiting_approval', 'waiting_changes')
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_tasks_active_approval_workflow_step
      ON tasks(related_workflow_instance_id, related_workflow_step_id)
      WHERE task_type = 'approval'
        AND related_workflow_instance_id IS NOT NULL
        AND related_workflow_step_id IS NOT NULL
        AND status NOT IN ('done', 'rejected', 'cancelled')
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_task_boards_default_per_workspace
      ON task_boards(workspace_id)
      WHERE name = 'Default board'
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_task_columns_board_mapped_status
      ON task_columns(board_id, mapped_status)
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_approval_actions_automated_step_action
      ON approval_actions(step_instance_id, action)
      WHERE action IN ('remind', 'escalate')
        AND (metadata->>'automated') = 'true'
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS uq_approval_actions_automated_step_action');
    await queryRunner.query('DROP INDEX IF EXISTS uq_task_columns_board_mapped_status');
    await queryRunner.query('DROP INDEX IF EXISTS uq_task_boards_default_per_workspace');
    await queryRunner.query('DROP INDEX IF EXISTS uq_tasks_active_approval_workflow_step');
    await queryRunner.query('DROP INDEX IF EXISTS uq_workflow_instances_active_file_version');
  }
}
