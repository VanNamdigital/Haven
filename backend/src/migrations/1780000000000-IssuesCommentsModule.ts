import { MigrationInterface, QueryRunner } from 'typeorm';

export class IssuesCommentsModule1780000000000 implements MigrationInterface {
  name = 'IssuesCommentsModule1780000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS issues (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        target_type varchar(32) NOT NULL,
        target_id uuid NOT NULL,
        title varchar(255) NOT NULL,
        description text NOT NULL DEFAULT '',
        status varchar(24) NOT NULL DEFAULT 'open',
        priority varchar(16) NOT NULL DEFAULT 'medium',
        created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        assigned_to uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        closed_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_issues_workspace_target ON issues(workspace_id, target_type, target_id)');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_issues_workspace_status ON issues(workspace_id, status)');
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_issues_workspace_updated ON issues(workspace_id, updated_at)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS issue_messages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
        sender_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        message text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        deleted_at timestamptz NULL
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_issue_messages_issue_created ON issue_messages(issue_id, created_at)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS issue_attachments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
        message_id uuid NULL REFERENCES issue_messages(id) ON DELETE CASCADE,
        file_id uuid NULL REFERENCES files(id) ON DELETE RESTRICT,
        uploaded_file_id uuid NULL REFERENCES files(id) ON DELETE RESTRICT,
        attachment_type varchar(32) NOT NULL,
        created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT chk_issue_attachment_file_ref CHECK (file_id IS NOT NULL OR uploaded_file_id IS NOT NULL)
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_issue_attachments_issue_message ON issue_attachments(issue_id, message_id)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS issue_mentions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
        message_id uuid NULL REFERENCES issue_messages(id) ON DELETE CASCADE,
        mentioned_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now(),
        is_read boolean NOT NULL DEFAULT false
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_issue_mentions_user_read ON issue_mentions(mentioned_user_id, is_read)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS issue_locations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
        location_type varchar(32) NOT NULL,
        page_number integer NULL,
        object_id varchar(255) NULL,
        position_x double precision NULL,
        position_y double precision NULL,
        position_z double precision NULL,
        bbox_json jsonb NULL,
        camera_state jsonb NULL,
        metadata_json jsonb NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_issue_locations_issue_type ON issue_locations(issue_id, location_type)');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS issue_watchers (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_issue_watcher UNIQUE(issue_id, user_id)
      );
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_issue_watchers_user ON issue_watchers(user_id)');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS issue_watchers');
    await queryRunner.query('DROP TABLE IF EXISTS issue_locations');
    await queryRunner.query('DROP TABLE IF EXISTS issue_mentions');
    await queryRunner.query('DROP TABLE IF EXISTS issue_attachments');
    await queryRunner.query('DROP TABLE IF EXISTS issue_messages');
    await queryRunner.query('DROP TABLE IF EXISTS issues');
  }
}
