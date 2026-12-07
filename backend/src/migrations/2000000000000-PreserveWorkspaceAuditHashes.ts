import { MigrationInterface, QueryRunner } from 'typeorm';

export class PreserveWorkspaceAuditHashes2000000000000 implements MigrationInterface {
  name = 'PreserveWorkspaceAuditHashes2000000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      DECLARE constraint_name text;
      BEGIN
        SELECT constraint_row.conname INTO constraint_name
        FROM pg_constraint constraint_row
        JOIN pg_class table_row ON table_row.oid = constraint_row.conrelid
        JOIN pg_namespace schema_row ON schema_row.oid = table_row.relnamespace
        WHERE table_row.relname = 'audit_logs'
          AND schema_row.nspname = current_schema()
          AND constraint_row.contype = 'f'
          AND pg_get_constraintdef(constraint_row.oid) LIKE 'FOREIGN KEY (workspace_id)%';
        IF constraint_name IS NOT NULL THEN
          EXECUTE format('ALTER TABLE audit_logs DROP CONSTRAINT %I', constraint_name);
        END IF;
      END $$;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE audit_logs
      ADD CONSTRAINT fk_audit_logs_workspace_id
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE SET NULL;
    `);
  }
}
