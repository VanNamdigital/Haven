import { MigrationInterface, QueryRunner } from 'typeorm';

export class SpecialAccessRequests1770000000000 implements MigrationInterface {
  name = 'SpecialAccessRequests1770000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS special_access_requests (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        requester_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        approver_id uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        revoked_by uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        target_type varchar(24) NOT NULL,
        target_user_id uuid NULL REFERENCES users(id) ON DELETE CASCADE,
        target_workspace_id uuid NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        permissions text[] NOT NULL DEFAULT '{}',
        status varchar(24) NOT NULL DEFAULT 'requested',
        request_reason varchar(1000) NOT NULL,
        approval_reason varchar(1000) NULL,
        revoke_reason varchar(1000) NULL,
        expires_at timestamptz NULL,
        approved_at timestamptz NULL,
        revoked_at timestamptz NULL,
        last_used_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT chk_special_access_target CHECK (
          (target_type = 'user' AND target_user_id IS NOT NULL AND target_workspace_id IS NULL)
          OR
          (target_type = 'workspace' AND target_workspace_id IS NOT NULL)
        )
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_special_access_status_expires
      ON special_access_requests(status, expires_at);
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_special_access_target_user_status
      ON special_access_requests(target_user_id, status);
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_special_access_target_workspace_status
      ON special_access_requests(target_workspace_id, status);
    `);
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS trg_special_access_requests_updated_at ON special_access_requests;
      CREATE TRIGGER trg_special_access_requests_updated_at
      BEFORE UPDATE ON special_access_requests
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TRIGGER IF EXISTS trg_special_access_requests_updated_at ON special_access_requests');
    await queryRunner.query('DROP TABLE IF EXISTS special_access_requests');
  }
}
