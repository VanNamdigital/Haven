import { MigrationInterface, QueryRunner } from 'typeorm';

export class SafeTrashPurge2010000000000 implements MigrationInterface {
  name = 'SafeTrashPurge2010000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE workspaces
      SET retention_policy = jsonb_set(retention_policy, '{trashRetentionDays}', '30'::jsonb)
      WHERE retention_policy->>'trashRetentionDays' = '93';
    `);
    await queryRunner.query(`
      ALTER TABLE workspaces
      ALTER COLUMN retention_policy SET DEFAULT '{"trashRetentionDays":30,"legalHoldEnabled":false}'::jsonb;
    `);
    await queryRunner.query('ALTER TABLE files ADD COLUMN purge_requested_at timestamptz NULL');
    await queryRunner.query(`
      CREATE TABLE trash_object_cleanups (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT,
        pool_owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        file_id uuid NOT NULL,
        parent_id uuid NULL,
        early_purge boolean NOT NULL DEFAULT false,
        object_key varchar(512) NULL UNIQUE,
        size_bytes bigint NOT NULL,
        status varchar(24) NOT NULL DEFAULT 'pending',
        attempts integer NOT NULL DEFAULT 0,
        last_error text NULL,
        next_attempt_at timestamptz NOT NULL DEFAULT now(),
        completed_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_trash_object_cleanups_pending
        ON trash_object_cleanups(status, next_attempt_at);
    `);
    await queryRunner.query(`
      CREATE TRIGGER trg_trash_object_cleanups_updated_at
      BEFORE UPDATE ON trash_object_cleanups
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const pending = await queryRunner.query(
      `SELECT count(*)::text AS count FROM trash_object_cleanups WHERE status = 'pending'`,
    ) as Array<{ count: string }>;
    if (Number(pending[0]?.count ?? 0) > 0) {
      throw new Error('Cannot roll back while trash object cleanup tasks are pending.');
    }
    await queryRunner.query('DROP TABLE trash_object_cleanups');
    await queryRunner.query('ALTER TABLE files DROP COLUMN IF EXISTS purge_requested_at');
    await queryRunner.query(`
      ALTER TABLE workspaces
      ALTER COLUMN retention_policy SET DEFAULT '{"trashRetentionDays":93,"legalHoldEnabled":false,"preventPermanentDeleteOnHold":true}'::jsonb;
    `);
  }
}
