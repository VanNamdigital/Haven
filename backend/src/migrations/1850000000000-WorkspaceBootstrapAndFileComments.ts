import { MigrationInterface, QueryRunner } from 'typeorm';

export class WorkspaceBootstrapAndFileComments1850000000000 implements MigrationInterface {
  name = 'WorkspaceBootstrapAndFileComments1850000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      WITH ranked_personal_workspaces AS (
        SELECT
          id,
          row_number() OVER (
            PARTITION BY created_by
            ORDER BY is_archived ASC, created_at ASC, id ASC
          ) AS rank
        FROM workspaces
        WHERE type = 'personal'
      )
      UPDATE workspaces workspace
      SET
        is_archived = true,
        archived_at = COALESCE(workspace.archived_at, now()),
        last_activity_at = COALESCE(workspace.last_activity_at, workspace.updated_at, workspace.created_at)
      FROM ranked_personal_workspaces ranked
      WHERE workspace.id = ranked.id
        AND ranked.rank > 1
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_active_personal_workspace_per_user
      ON workspaces(created_by)
      WHERE type = 'personal'
        AND is_archived = false
    `);

    await queryRunner.query(`
      ALTER TABLE issues
      ADD COLUMN IF NOT EXISTS thread_type varchar(32) NOT NULL DEFAULT 'issue'
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_issues_workspace_thread_type
      ON issues(workspace_id, thread_type, updated_at)
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_file_comment_thread
      ON issues(workspace_id, target_type, target_id, thread_type)
      WHERE thread_type = 'file_comment'
        AND target_type = 'file'
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS uq_file_comment_thread');
    await queryRunner.query('DROP INDEX IF EXISTS idx_issues_workspace_thread_type');
    await queryRunner.query('ALTER TABLE issues DROP COLUMN IF EXISTS thread_type');
    await queryRunner.query('DROP INDEX IF EXISTS uq_active_personal_workspace_per_user');
  }
}
