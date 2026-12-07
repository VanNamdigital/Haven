import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnterpriseAdminLifecycleQuotaRetention1740000000000 implements MigrationInterface {
  name = 'EnterpriseAdminLifecycleQuotaRetention1740000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS status varchar(24) NOT NULL DEFAULT 'active',
      ADD COLUMN IF NOT EXISTS locked_at timestamptz NULL,
      ADD COLUMN IF NOT EXISTS deactivated_at timestamptz NULL,
      ADD COLUMN IF NOT EXISTS storage_quota_bytes bigint NOT NULL DEFAULT 5368709120,
      ADD COLUMN IF NOT EXISTS storage_used_bytes bigint NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS team_id varchar(128) NULL,
      ADD COLUMN IF NOT EXISTS team_quota_bytes bigint NULL;
    `);

    await queryRunner.query(`
      ALTER TABLE workspaces
      ADD COLUMN IF NOT EXISTS retention_policy jsonb NOT NULL DEFAULT '{
        "trashRetentionDays": 30,
        "legalHoldEnabled": false
      }'::jsonb;
    `);

    await queryRunner.query(`
      ALTER TABLE files
      ADD COLUMN IF NOT EXISTS legal_hold_until timestamptz NULL,
      ADD COLUMN IF NOT EXISTS legal_hold_reason varchar(512) NULL;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS workspace_custom_roles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name varchar(80) NOT NULL,
        description varchar(512) NOT NULL DEFAULT '',
        permissions text[] NOT NULL DEFAULT '{}',
        created_by uuid NOT NULL REFERENCES users(id),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_workspace_custom_role_name UNIQUE (workspace_id, name)
      );
      CREATE INDEX IF NOT EXISTS idx_workspace_custom_roles_workspace ON workspace_custom_roles(workspace_id);
    `);

    await queryRunner.query(`
      ALTER TABLE workspace_members
      ADD COLUMN IF NOT EXISTS custom_role_id uuid NULL REFERENCES workspace_custom_roles(id) ON DELETE SET NULL;
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS trg_workspace_custom_roles_updated_at ON workspace_custom_roles;
      CREATE TRIGGER trg_workspace_custom_roles_updated_at
      BEFORE UPDATE ON workspace_custom_roles
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE workspace_members DROP COLUMN IF EXISTS custom_role_id');
    await queryRunner.query('DROP TABLE IF EXISTS workspace_custom_roles');
    await queryRunner.query(`
      ALTER TABLE files
      DROP COLUMN IF EXISTS legal_hold_reason,
      DROP COLUMN IF EXISTS legal_hold_until;
    `);
    await queryRunner.query('ALTER TABLE workspaces DROP COLUMN IF EXISTS retention_policy');
    await queryRunner.query(`
      ALTER TABLE users
      DROP COLUMN IF EXISTS team_quota_bytes,
      DROP COLUMN IF EXISTS team_id,
      DROP COLUMN IF EXISTS storage_used_bytes,
      DROP COLUMN IF EXISTS storage_quota_bytes,
      DROP COLUMN IF EXISTS deactivated_at,
      DROP COLUMN IF EXISTS locked_at,
      DROP COLUMN IF EXISTS status;
    `);
  }
}
