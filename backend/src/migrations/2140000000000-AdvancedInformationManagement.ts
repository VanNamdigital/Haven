import { MigrationInterface, QueryRunner } from 'typeorm';
import { ISO_19650_CDE_PRESET } from './data/iso-19650-cde-v2.0-advanced.snapshot';
import { ISO_19650_CDE_PRESET as BASELINE } from './data/iso-19650-cde-v2.0.snapshot';

export class AdvancedInformationManagement2140000000000 implements MigrationInterface {
  name = 'AdvancedInformationManagement2140000000000';
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE files ADD COLUMN IF NOT EXISTS lifecycle_version integer NOT NULL DEFAULT 0;
      ALTER TABLE files ADD COLUMN IF NOT EXISTS metadata_version integer NOT NULL DEFAULT 0;
      ALTER TABLE approval_workflow_instances ADD COLUMN IF NOT EXISTS resource_snapshot jsonb;
      ALTER TABLE approval_workflow_instances ADD COLUMN IF NOT EXISTS resource_snapshot_hash varchar(64);
      ALTER TABLE approval_workflow_instances ADD COLUMN IF NOT EXISTS due_at timestamptz;
      ALTER TABLE approval_step_instances ADD COLUMN IF NOT EXISTS due_at timestamptz;
      ALTER TABLE approval_step_instances ADD COLUMN IF NOT EXISTS delegated_from uuid;
      ALTER TABLE approval_step_instances ADD COLUMN IF NOT EXISTS escalated_at timestamptz;
      CREATE INDEX IF NOT EXISTS idx_approval_step_overdue ON approval_step_instances(due_at) WHERE escalated_at IS NULL AND status = 'IN_PROGRESS';
      CREATE INDEX IF NOT EXISTS idx_approval_resource_snapshot ON approval_workflow_instances(resource_id, workflow_key, resource_snapshot_hash, status);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_active_approval_snapshot ON approval_workflow_instances(resource_id, workflow_key, resource_snapshot_hash)
        WHERE resource_snapshot_hash IS NOT NULL AND status IN ('PENDING', 'IN_PROGRESS');
      CREATE TABLE IF NOT EXISTS information_releases (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT,
        file_id uuid NOT NULL REFERENCES files(id) ON DELETE RESTRICT, file_version_id uuid NOT NULL REFERENCES file_versions(id) ON DELETE RESTRICT,
        lifecycle_version integer NOT NULL, from_state varchar(64) NOT NULL, to_state varchar(64) NOT NULL, file_name varchar(255) NOT NULL,
        snapshot jsonb NOT NULL, snapshot_hash varchar(64) NOT NULL, approval_ids jsonb NOT NULL DEFAULT '[]', reason text,
        created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT, created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_information_release_cycle UNIQUE(file_id, lifecycle_version));
      CREATE INDEX IF NOT EXISTS idx_information_release_workspace_file ON information_releases(workspace_id, file_id);
      CREATE TABLE IF NOT EXISTS information_requirements (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        code varchar(128) NOT NULL, kind varchar(16) NOT NULL CHECK(kind IN ('OIR','AIR','PIR','EIR')), title varchar(255) NOT NULL,
        revision integer NOT NULL DEFAULT 1, criteria jsonb NOT NULL DEFAULT '[]', created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_information_requirement_code UNIQUE(workspace_id, code));
      CREATE TABLE IF NOT EXISTS information_deliverables (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        code varchar(128) NOT NULL, title varchar(255) NOT NULL, task_team varchar(128) NOT NULL, contract_package varchar(128) NOT NULL,
        requirement_id uuid REFERENCES information_requirements(id) ON DELETE RESTRICT, responsible_user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        milestone varchar(128) NOT NULL, planned_at timestamptz NOT NULL, baseline_at timestamptz NOT NULL,
        dependency_ids jsonb NOT NULL DEFAULT '[]', status varchar(32) NOT NULL DEFAULT 'PLANNED' CHECK(status IN ('PLANNED','SUBMITTED','ACCEPTED','REJECTED')),
        release_id uuid REFERENCES information_releases(id) ON DELETE RESTRICT, submission_snapshot jsonb, decision jsonb,
        history jsonb NOT NULL DEFAULT '[]', lock_version integer NOT NULL DEFAULT 1,
        created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_information_deliverable_code UNIQUE(workspace_id, code));
      CREATE INDEX IF NOT EXISTS idx_information_deliverable_team ON information_deliverables(workspace_id, task_team);
      CREATE TABLE IF NOT EXISTS information_handover_packages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE RESTRICT,
        code varchar(128) NOT NULL, title varchar(255) NOT NULL, recipient_ids jsonb NOT NULL, manifest jsonb NOT NULL, manifest_hash varchar(64) NOT NULL,
        receipts jsonb NOT NULL DEFAULT '[]', created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT, created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_information_handover_code UNIQUE(workspace_id, code));
      CREATE OR REPLACE FUNCTION protect_information_release() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Information release evidence is immutable'; END $$;
      DROP TRIGGER IF EXISTS information_release_immutable ON information_releases;
      CREATE TRIGGER information_release_immutable BEFORE UPDATE OR DELETE ON information_releases FOR EACH ROW EXECUTE FUNCTION protect_information_release();
      CREATE OR REPLACE FUNCTION protect_information_handover() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Handover evidence is immutable'; END IF;
        IF (to_jsonb(NEW) - 'receipts') IS DISTINCT FROM (to_jsonb(OLD) - 'receipts')
          OR jsonb_array_length(NEW.receipts) < jsonb_array_length(OLD.receipts)
          OR OLD.receipts IS DISTINCT FROM COALESCE((SELECT jsonb_agg(value ORDER BY ordinality) FROM jsonb_array_elements(NEW.receipts) WITH ORDINALITY AS receipt(value, ordinality) WHERE ordinality <= jsonb_array_length(OLD.receipts)), '[]'::jsonb)
          THEN RAISE EXCEPTION 'Only append-only receipts can change'; END IF;
        RETURN NEW;
      END $$;
      DROP TRIGGER IF EXISTS information_handover_immutable ON information_handover_packages;
      CREATE TRIGGER information_handover_immutable BEFORE UPDATE OR DELETE ON information_handover_packages FOR EACH ROW EXECUTE FUNCTION protect_information_handover();`);
    // Contractual workspace snapshots remain unchanged; rebinding is explicit.
    await runner.query(`UPDATE preset_definitions SET schema = $1::jsonb, description = $2
      WHERE key = $3 AND semver = '2.0.0' AND is_system = true`, [JSON.stringify(ISO_19650_CDE_PRESET.schema), ISO_19650_CDE_PRESET.description, ISO_19650_CDE_PRESET.key]);
  }
  async down(runner: QueryRunner): Promise<void> {
    // Retain release and handover evidence when disabling this feature revision.
    await runner.query(`UPDATE preset_definitions SET schema = $1::jsonb, description = $2 WHERE key = $3 AND semver = '2.0.0' AND is_system = true`, [JSON.stringify(BASELINE.schema), BASELINE.description, BASELINE.key]);
  }
}
