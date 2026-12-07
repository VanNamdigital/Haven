import { MigrationInterface, QueryRunner } from 'typeorm';
export class GovernanceReconciliationCases2120000000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE governance_reconciliation_cases (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind varchar(16) NOT NULL CHECK(kind IN ('QUOTA','AUDIT')),
      snapshot jsonb NOT NULL, snapshot_sha256 char(64) NOT NULL,
      status varchar(20) NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','ACKNOWLEDGED','APPROVED','APPLIED')),
      created_by uuid NOT NULL, reviewed_by uuid NULL, decision varchar(32) NULL, review_note varchar(2000) NULL,
      created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz NULL, applied_at timestamptz NULL,
      CHECK(snapshot_sha256 ~ '^[a-f0-9]{64}$'),
      CHECK(status='OPEN' OR (decision IS NOT NULL AND review_note IS NOT NULL AND reviewed_by IS NOT NULL AND reviewed_by<>created_by AND reviewed_at IS NOT NULL AND length(trim(review_note))>=10)),
      CHECK((status='OPEN' AND decision IS NULL AND review_note IS NULL AND reviewed_by IS NULL AND reviewed_at IS NULL AND applied_at IS NULL) OR
            (status='ACKNOWLEDGED' AND decision='ACKNOWLEDGE_EXCEPTION' AND applied_at IS NULL) OR
            (status='APPROVED' AND kind='QUOTA' AND decision='REPAIR_QUOTA' AND applied_at IS NULL) OR
            (status='APPLIED' AND kind='QUOTA' AND decision='REPAIR_QUOTA' AND applied_at IS NOT NULL))
    ); CREATE INDEX ix_reconciliation_cases ON governance_reconciliation_cases(status,created_at);
    CREATE FUNCTION protect_reconciliation_evidence() RETURNS trigger AS $$ BEGIN
      IF TG_OP='INSERT' THEN IF NEW.status<>'OPEN' THEN RAISE EXCEPTION 'Reconciliation must start with an open snapshot'; END IF; RETURN NEW; END IF;
      IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'Reconciliation evidence cannot be removed'; END IF;
      IF NEW.id IS DISTINCT FROM OLD.id OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.snapshot IS DISTINCT FROM OLD.snapshot OR NEW.snapshot_sha256 IS DISTINCT FROM OLD.snapshot_sha256 OR NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN RAISE EXCEPTION 'Reconciliation snapshot is immutable'; END IF;
      IF NOT ((OLD.status='OPEN' AND NEW.status IN ('ACKNOWLEDGED','APPROVED')) OR (OLD.status='APPROVED' AND NEW.status='APPLIED' AND NEW.reviewed_by IS NOT DISTINCT FROM OLD.reviewed_by AND NEW.review_note IS NOT DISTINCT FROM OLD.review_note AND NEW.reviewed_at IS NOT DISTINCT FROM OLD.reviewed_at AND NEW.decision IS NOT DISTINCT FROM OLD.decision)) THEN RAISE EXCEPTION 'Invalid reconciliation transition'; END IF;
      RETURN NEW;
    END $$ LANGUAGE plpgsql;
    CREATE TRIGGER reconciliation_snapshot_guard BEFORE INSERT OR UPDATE OR DELETE ON governance_reconciliation_cases FOR EACH ROW EXECUTE FUNCTION protect_reconciliation_evidence();
    CREATE TRIGGER reconciliation_truncate_guard BEFORE TRUNCATE ON governance_reconciliation_cases FOR EACH STATEMENT EXECUTE FUNCTION protect_reconciliation_evidence();`);
  }
  async down(): Promise<void> { throw new Error('Preserve reconciliation decisions and evidence; use a forward migration.'); }
}
