import { MigrationInterface, QueryRunner } from 'typeorm';

export class TransmittalModule1880000000000 implements MigrationInterface {
  name = 'TransmittalModule1880000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE transmittals (
        id uuid NOT NULL DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL,
        transmittal_number varchar(128) NOT NULL,
        title varchar(512) NOT NULL,
        description text DEFAULT NULL,
        type varchar(32) NOT NULL,
        purpose varchar(32) NOT NULL,
        priority varchar(16) NOT NULL DEFAULT 'normal',
        status varchar(32) NOT NULL DEFAULT 'draft',
        confidentiality varchar(24) NOT NULL DEFAULT 'internal',
        sender_org_name varchar(255) DEFAULT NULL,
        sender_user_id uuid DEFAULT NULL,
        recipient_org_name varchar(255) DEFAULT NULL,
        response_due_date timestamptz DEFAULT NULL,
        sent_date timestamptz DEFAULT NULL,
        closed_date timestamptz DEFAULT NULL,
        previous_transmittal_id uuid DEFAULT NULL,
        superseded_by_id uuid DEFAULT NULL,
        recall_reason text DEFAULT NULL,
        cancel_reason text DEFAULT NULL,
        reference_number varchar(255) DEFAULT NULL,
        contract_package varchar(255) DEFAULT NULL,
        discipline varchar(64) DEFAULT NULL,
        tags text[] NOT NULL DEFAULT '{}',
        created_by uuid NOT NULL,
        updated_by uuid DEFAULT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_transmittals PRIMARY KEY (id),
        CONSTRAINT uq_transmittal_number UNIQUE (transmittal_number),
        CONSTRAINT fk_transmittals_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
        CONSTRAINT fk_transmittals_sender_user FOREIGN KEY (sender_user_id) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_transmittals_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_transmittals_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_transmittals_previous FOREIGN KEY (previous_transmittal_id) REFERENCES transmittals(id) ON DELETE SET NULL,
        CONSTRAINT fk_transmittals_superseded_by FOREIGN KEY (superseded_by_id) REFERENCES transmittals(id) ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`CREATE INDEX idx_transmittals_workspace_status ON transmittals(workspace_id, status)`);
    await queryRunner.query(`CREATE INDEX idx_transmittals_workspace_number ON transmittals(workspace_id, transmittal_number)`);

    await queryRunner.query(`
      CREATE TABLE transmittal_documents (
        id uuid NOT NULL DEFAULT uuid_generate_v4(),
        transmittal_id uuid NOT NULL,
        file_id uuid NOT NULL,
        file_version_id uuid DEFAULT NULL,
        document_code varchar(128) DEFAULT NULL,
        purpose_of_issue varchar(128) DEFAULT NULL,
        required_response varchar(32) NOT NULL DEFAULT 'review_and_approve',
        reviewer_id uuid DEFAULT NULL,
        review_due_date timestamptz DEFAULT NULL,
        approval_status varchar(32) NOT NULL DEFAULT 'pending',
        sort_order int NOT NULL DEFAULT 0,
        created_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_transmittal_documents PRIMARY KEY (id),
        CONSTRAINT fk_transmittal_docs_transmittal FOREIGN KEY (transmittal_id) REFERENCES transmittals(id) ON DELETE CASCADE,
        CONSTRAINT fk_transmittal_docs_file FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE RESTRICT,
        CONSTRAINT fk_transmittal_docs_file_version FOREIGN KEY (file_version_id) REFERENCES file_versions(id) ON DELETE SET NULL,
        CONSTRAINT fk_transmittal_docs_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_transmittal_docs_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`CREATE INDEX idx_transmittal_docs_transmittal ON transmittal_documents(transmittal_id)`);
    await queryRunner.query(`CREATE INDEX idx_transmittal_docs_file ON transmittal_documents(file_id)`);
    await queryRunner.query(`CREATE INDEX idx_transmittal_docs_approval_status ON transmittal_documents(approval_status)`);

    await queryRunner.query(`
      CREATE TABLE transmittal_recipients (
        id uuid NOT NULL DEFAULT uuid_generate_v4(),
        transmittal_id uuid NOT NULL,
        recipient_type varchar(24) NOT NULL,
        recipient_user_id uuid DEFAULT NULL,
        recipient_org_name varchar(255) DEFAULT NULL,
        recipient_email varchar(255) DEFAULT NULL,
        is_primary boolean NOT NULL DEFAULT false,
        acknowledged_at timestamptz DEFAULT NULL,
        acknowledged_ip varchar(64) DEFAULT NULL,
        opened_at timestamptz DEFAULT NULL,
        downloaded_at timestamptz DEFAULT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_transmittal_recipients PRIMARY KEY (id),
        CONSTRAINT fk_transmittal_recipients_transmittal FOREIGN KEY (transmittal_id) REFERENCES transmittals(id) ON DELETE CASCADE,
        CONSTRAINT fk_transmittal_recipients_user FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`CREATE INDEX idx_transmittal_recipients_transmittal ON transmittal_recipients(transmittal_id)`);
    await queryRunner.query(`CREATE INDEX idx_transmittal_recipients_user ON transmittal_recipients(recipient_user_id)`);
    await queryRunner.query(`ALTER TABLE transmittal_recipients ADD CONSTRAINT uq_transmittal_recipients_user UNIQUE (transmittal_id, recipient_user_id)`);

    await queryRunner.query(`
      CREATE TABLE transmittal_reviews (
        id uuid NOT NULL DEFAULT uuid_generate_v4(),
        transmittal_id uuid NOT NULL,
        transmittal_document_id uuid DEFAULT NULL,
        reviewer_id uuid NOT NULL,
        review_type varchar(24) NOT NULL DEFAULT 'general',
        status varchar(16) NOT NULL DEFAULT 'pending',
        result varchar(32) DEFAULT NULL,
        started_at timestamptz DEFAULT NULL,
        completed_at timestamptz DEFAULT NULL,
        due_date timestamptz DEFAULT NULL,
        comment text DEFAULT NULL,
        checklist_responses jsonb NOT NULL DEFAULT '{}',
        created_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_transmittal_reviews PRIMARY KEY (id),
        CONSTRAINT fk_transmittal_reviews_transmittal FOREIGN KEY (transmittal_id) REFERENCES transmittals(id) ON DELETE CASCADE,
        CONSTRAINT fk_transmittal_reviews_document FOREIGN KEY (transmittal_document_id) REFERENCES transmittal_documents(id) ON DELETE RESTRICT,
        CONSTRAINT fk_transmittal_reviews_reviewer FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_transmittal_reviews_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`CREATE INDEX idx_transmittal_reviews_transmittal ON transmittal_reviews(transmittal_id)`);
    await queryRunner.query(`CREATE INDEX idx_transmittal_reviews_reviewer_status ON transmittal_reviews(reviewer_id, status)`);
    await queryRunner.query(`CREATE INDEX idx_transmittal_reviews_due_date ON transmittal_reviews(due_date)`);

    await queryRunner.query(`
      CREATE TABLE transmittal_comments (
        id uuid NOT NULL DEFAULT uuid_generate_v4(),
        transmittal_id uuid NOT NULL,
        transmittal_document_id uuid DEFAULT NULL,
        review_id uuid DEFAULT NULL,
        parent_comment_id uuid DEFAULT NULL,
        author_id uuid NOT NULL,
        comment_type varchar(24) NOT NULL DEFAULT 'general',
        content text NOT NULL,
        status varchar(16) NOT NULL DEFAULT 'open',
        priority varchar(16) NOT NULL DEFAULT 'normal',
        severity varchar(12) DEFAULT NULL,
        mentioned_user_ids uuid[] NOT NULL DEFAULT '{}',
        resolved_at timestamptz DEFAULT NULL,
        resolved_by uuid DEFAULT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_transmittal_comments PRIMARY KEY (id),
        CONSTRAINT fk_transmittal_comments_transmittal FOREIGN KEY (transmittal_id) REFERENCES transmittals(id) ON DELETE CASCADE,
        CONSTRAINT fk_transmittal_comments_document FOREIGN KEY (transmittal_document_id) REFERENCES transmittal_documents(id) ON DELETE SET NULL,
        CONSTRAINT fk_transmittal_comments_review FOREIGN KEY (review_id) REFERENCES transmittal_reviews(id) ON DELETE SET NULL,
        CONSTRAINT fk_transmittal_comments_parent FOREIGN KEY (parent_comment_id) REFERENCES transmittal_comments(id) ON DELETE CASCADE,
        CONSTRAINT fk_transmittal_comments_author FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_transmittal_comments_resolved_by FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`CREATE INDEX idx_transmittal_comments_transmittal ON transmittal_comments(transmittal_id)`);
    await queryRunner.query(`CREATE INDEX idx_transmittal_comments_author ON transmittal_comments(author_id)`);
    await queryRunner.query(`CREATE INDEX idx_transmittal_comments_parent ON transmittal_comments(parent_comment_id)`);
    await queryRunner.query(`CREATE INDEX idx_transmittal_comments_status ON transmittal_comments(status)`);

    await queryRunner.query(`
      CREATE TABLE transmittal_attachments (
        id uuid NOT NULL DEFAULT uuid_generate_v4(),
        transmittal_id uuid DEFAULT NULL,
        comment_id uuid DEFAULT NULL,
        file_name varchar(512) NOT NULL,
        storage_key varchar(512) NOT NULL,
        mime_type varchar(255) DEFAULT NULL,
        size_bytes bigint DEFAULT NULL,
        uploaded_by uuid DEFAULT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_transmittal_attachments PRIMARY KEY (id),
        CONSTRAINT fk_transmittal_attachments_transmittal FOREIGN KEY (transmittal_id) REFERENCES transmittals(id) ON DELETE CASCADE,
        CONSTRAINT fk_transmittal_attachments_comment FOREIGN KEY (comment_id) REFERENCES transmittal_comments(id) ON DELETE CASCADE,
        CONSTRAINT fk_transmittal_attachments_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`CREATE INDEX idx_transmittal_attachments_transmittal ON transmittal_attachments(transmittal_id)`);
    await queryRunner.query(`CREATE INDEX idx_transmittal_attachments_comment ON transmittal_attachments(comment_id)`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX idx_transmittal_attachments_comment`);
    await queryRunner.query(`DROP INDEX idx_transmittal_attachments_transmittal`);
    await queryRunner.query(`DROP TABLE transmittal_attachments`);
    await queryRunner.query(`DROP INDEX idx_transmittal_comments_status`);
    await queryRunner.query(`DROP INDEX idx_transmittal_comments_parent`);
    await queryRunner.query(`DROP INDEX idx_transmittal_comments_author`);
    await queryRunner.query(`DROP INDEX idx_transmittal_comments_transmittal`);
    await queryRunner.query(`DROP TABLE transmittal_comments`);
    await queryRunner.query(`DROP INDEX idx_transmittal_reviews_due_date`);
    await queryRunner.query(`DROP INDEX idx_transmittal_reviews_reviewer_status`);
    await queryRunner.query(`DROP INDEX idx_transmittal_reviews_transmittal`);
    await queryRunner.query(`DROP TABLE transmittal_reviews`);
    await queryRunner.query(`ALTER TABLE transmittal_recipients DROP CONSTRAINT IF EXISTS uq_transmittal_recipients_user`);
    await queryRunner.query(`DROP INDEX idx_transmittal_recipients_user`);
    await queryRunner.query(`DROP INDEX idx_transmittal_recipients_transmittal`);
    await queryRunner.query(`DROP TABLE transmittal_recipients`);
    await queryRunner.query(`DROP INDEX idx_transmittal_docs_approval_status`);
    await queryRunner.query(`DROP INDEX idx_transmittal_docs_file`);
    await queryRunner.query(`DROP INDEX idx_transmittal_docs_transmittal`);
    await queryRunner.query(`DROP TABLE transmittal_documents`);
    await queryRunner.query(`DROP INDEX idx_transmittals_workspace_number`);
    await queryRunner.query(`DROP INDEX idx_transmittals_workspace_status`);
    await queryRunner.query(`DROP TABLE transmittals`);
  }
}
