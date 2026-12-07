import { MigrationInterface, QueryRunner } from 'typeorm';

export class PersonalStoragePools1800000000000 implements MigrationInterface {
  name = 'PersonalStoragePools1800000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS storage_pools (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        pool_type varchar(24) NOT NULL DEFAULT 'personal',
        quota_bytes bigint NOT NULL DEFAULT 5368709120,
        used_bytes bigint NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_storage_pool_owner_type UNIQUE (owner_user_id, pool_type)
      );
    `);

    await queryRunner.query(`
      INSERT INTO storage_pools (owner_user_id, pool_type, quota_bytes, used_bytes)
      SELECT id, 'personal', storage_quota_bytes, storage_used_bytes
      FROM users
      ON CONFLICT (owner_user_id, pool_type) DO UPDATE
        SET quota_bytes = EXCLUDED.quota_bytes,
            used_bytes = EXCLUDED.used_bytes,
            updated_at = now();
    `);

    await queryRunner.query(`
      ALTER TABLE workspaces
        ADD COLUMN IF NOT EXISTS quota_limit_bytes bigint NULL,
        ADD COLUMN IF NOT EXISTS avatar_url varchar(1000) NULL,
        ADD COLUMN IF NOT EXISTS color varchar(24) NOT NULL DEFAULT '#0f6cbd',
        ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}',
        ADD COLUMN IF NOT EXISTS visibility varchar(24) NOT NULL DEFAULT 'private',
        ADD COLUMN IF NOT EXISTS default_member_role varchar(24) NOT NULL DEFAULT 'viewer',
        ADD COLUMN IF NOT EXISTS allow_member_invite boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS allow_public_share_link boolean NOT NULL DEFAULT true,
        ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS archived_at timestamptz NULL,
        ADD COLUMN IF NOT EXISTS last_activity_at timestamptz NULL;
    `);

    await queryRunner.query(`
      ALTER TABLE storage_reservations
        ADD COLUMN IF NOT EXISTS pool_owner_user_id uuid NULL REFERENCES users(id) ON DELETE CASCADE;
    `);

    await queryRunner.query(`
      UPDATE storage_reservations reservation
      SET pool_owner_user_id = workspace.created_by
      FROM workspaces workspace
      WHERE reservation.workspace_id = workspace.id
        AND reservation.pool_owner_user_id IS NULL;
    `);

    await queryRunner.query(`
      UPDATE workspaces
      SET last_activity_at = COALESCE(last_activity_at, updated_at, created_at);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE storage_reservations
        DROP COLUMN IF EXISTS pool_owner_user_id;
    `);
    await queryRunner.query(`
      ALTER TABLE workspaces
        DROP COLUMN IF EXISTS last_activity_at,
        DROP COLUMN IF EXISTS archived_at,
        DROP COLUMN IF EXISTS is_archived,
        DROP COLUMN IF EXISTS allow_public_share_link,
        DROP COLUMN IF EXISTS allow_member_invite,
        DROP COLUMN IF EXISTS default_member_role,
        DROP COLUMN IF EXISTS visibility,
        DROP COLUMN IF EXISTS tags,
        DROP COLUMN IF EXISTS color,
        DROP COLUMN IF EXISTS avatar_url,
        DROP COLUMN IF EXISTS quota_limit_bytes;
    `);
    await queryRunner.query('DROP TABLE IF EXISTS storage_pools;');
  }
}
