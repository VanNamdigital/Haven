import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Approval workflow instances + ESign envelopes + transmittal pin columns (Phase 3).
 */
export class CreateApprovalAndESignTables1980000000000 implements MigrationInterface {
  name = 'CreateApprovalAndESignTables1980000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS approval_workflow_instances (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL,
        workflow_key varchar(128) NOT NULL,
        definition_snapshot jsonb NOT NULL,
        resource_type varchar(32) NOT NULL,
        resource_id uuid NOT NULL,
        status varchar(32) NOT NULL DEFAULT 'PENDING',
        started_by uuid NOT NULL,
        started_at timestamptz NOT NULL DEFAULT now(),
        completed_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_approval_wf_instances_ws
      ON approval_workflow_instances(workspace_id)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_approval_wf_instances_resource
      ON approval_workflow_instances(resource_type, resource_id)
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS approval_step_instances (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workflow_instance_id uuid NOT NULL,
        step_key varchar(128) NOT NULL,
        status varchar(24) NOT NULL DEFAULT 'PENDING',
        approver_user_id uuid NULL,
        decided_at timestamptz NULL,
        decision_comment text NULL,
        esign_envelope_id uuid NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_approval_step_instances_wf
          FOREIGN KEY (workflow_instance_id)
          REFERENCES approval_workflow_instances(id) ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_approval_step_instances_wf
      ON approval_step_instances(workflow_instance_id)
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS esign_envelopes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        provider varchar(64) NOT NULL,
        external_envelope_id varchar(255) NULL,
        approval_step_instance_id uuid NULL,
        file_version_id uuid NULL,
        status varchar(32) NOT NULL DEFAULT 'CREATED',
        signer_user_id uuid NULL,
        signed_at timestamptz NULL,
        provider_payload jsonb NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_esign_envelopes_status
      ON esign_envelopes(status)
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'transmittal_documents' AND column_name = 'pinned_file_name'
        ) THEN
          ALTER TABLE transmittal_documents
          ADD COLUMN pinned_file_name varchar(255) NULL,
          ADD COLUMN pinned_size_bytes bigint NULL,
          ADD COLUMN superseded_by_item_id uuid NULL;
        END IF;
      END $$;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE transmittal_documents DROP COLUMN IF EXISTS superseded_by_item_id`,
    );
    await queryRunner.query(
      `ALTER TABLE transmittal_documents DROP COLUMN IF EXISTS pinned_size_bytes`,
    );
    await queryRunner.query(
      `ALTER TABLE transmittal_documents DROP COLUMN IF EXISTS pinned_file_name`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS esign_envelopes`);
    await queryRunner.query(`DROP TABLE IF EXISTS approval_step_instances`);
    await queryRunner.query(`DROP TABLE IF EXISTS approval_workflow_instances`);
  }
}
