import { MigrationInterface, QueryRunner } from 'typeorm';

export class StorageReservations1760000000000 implements MigrationInterface {
  name = 'StorageReservations1760000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS storage_reservations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        pool_owner_user_id uuid NULL REFERENCES users(id) ON DELETE CASCADE,
        team_id varchar(128) NULL,
        file_id uuid NULL REFERENCES files(id) ON DELETE SET NULL,
        version_id uuid NULL REFERENCES file_versions(id) ON DELETE SET NULL,
        object_key varchar(512) NOT NULL,
        size_bytes bigint NOT NULL,
        status varchar(24) NOT NULL DEFAULT 'reserved',
        expires_at timestamptz NOT NULL,
        released_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_storage_reservations_object_key UNIQUE (object_key)
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_storage_reservations_workspace_status
      ON storage_reservations(workspace_id, status);
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_storage_reservations_user_status
      ON storage_reservations(user_id, status);
    `);
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS trg_storage_reservations_updated_at ON storage_reservations;
      CREATE TRIGGER trg_storage_reservations_updated_at
      BEFORE UPDATE ON storage_reservations
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TRIGGER IF EXISTS trg_storage_reservations_updated_at ON storage_reservations');
    await queryRunner.query('DROP TABLE IF EXISTS storage_reservations');
  }
}
