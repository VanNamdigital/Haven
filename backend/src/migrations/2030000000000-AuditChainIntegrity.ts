import { MigrationInterface, QueryRunner } from 'typeorm';

export class AuditChainIntegrity2030000000000 implements MigrationInterface {
  name = 'AuditChainIntegrity2030000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // Only add ordering/version metadata; never rewrite historical payloads/hashes.
    // ACCESS EXCLUSIVE prevents old writers from inserting during backfill.
    await queryRunner.query('LOCK TABLE audit_logs IN ACCESS EXCLUSIVE MODE');
    await queryRunner.query(`
      ALTER TABLE audit_logs ADD COLUMN hash_version smallint NOT NULL DEFAULT 1;
      ALTER TABLE audit_logs ADD COLUMN chain_sequence bigint;
      WITH ordered AS (
        SELECT id, row_number() OVER (ORDER BY created_at, id) AS sequence
        FROM audit_logs
      ) UPDATE audit_logs AS audit SET chain_sequence = ordered.sequence
        FROM ordered WHERE audit.id = ordered.id;
      CREATE SEQUENCE audit_logs_chain_sequence_seq OWNED BY audit_logs.chain_sequence;
      SELECT setval('audit_logs_chain_sequence_seq',
        COALESCE((SELECT max(chain_sequence) FROM audit_logs), 0) + 1, false);
      ALTER TABLE audit_logs ALTER COLUMN chain_sequence SET DEFAULT nextval('audit_logs_chain_sequence_seq');
      ALTER TABLE audit_logs ALTER COLUMN chain_sequence SET NOT NULL;
      ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_chain_sequence_unique UNIQUE (chain_sequence);
      ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_hash_version_supported CHECK (hash_version IN (1, 2));
      CREATE INDEX idx_audit_chain_sequence ON audit_logs(workspace_id, chain_sequence DESC);
    `);
    // user_id is hashed evidence, like workspace_id: deleting a user must not
    // silently change the historical payload through ON DELETE SET NULL.
    await queryRunner.query(`
      DO $$ DECLARE constraint_name text; BEGIN
        FOR constraint_name IN
          SELECT conname FROM pg_constraint
          WHERE conrelid = 'audit_logs'::regclass AND contype = 'f'
            AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (user_id)%'
        LOOP EXECUTE format('ALTER TABLE audit_logs DROP CONSTRAINT %I', constraint_name); END LOOP;
      END $$;
      CREATE FUNCTION reject_audit_log_mutation() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'audit_logs are append-only' USING ERRCODE = '55000'; END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER audit_logs_append_only
        BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_logs
        FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_log_mutation();
    `);
  }

  async down(): Promise<void> {
    throw new Error('Audit evidence protection cannot be rolled back automatically. Restore a reviewed backup or apply a reviewed forward migration.');
  }
}
