import { MigrationInterface, QueryRunner } from 'typeorm';

export class WorkspaceDocumentLinks1830000000000 implements MigrationInterface {
  name = 'WorkspaceDocumentLinks1830000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS workspace_document_links (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL,
        source_type varchar(48) NOT NULL,
        source_id uuid NOT NULL,
        file_id uuid NOT NULL,
        file_version_id uuid NULL,
        link_type varchar(32) NOT NULL DEFAULT 'reference',
        label varchar(160) NULL,
        metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_workspace_document_links_workspace
          FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
        CONSTRAINT fk_workspace_document_links_file
          FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE RESTRICT,
        CONSTRAINT fk_workspace_document_links_file_version
          FOREIGN KEY (file_version_id) REFERENCES file_versions(id) ON DELETE SET NULL,
        CONSTRAINT fk_workspace_document_links_created_by
          FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_workspace_document_links_source
      ON workspace_document_links(workspace_id, source_type, source_id)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_workspace_document_links_file
      ON workspace_document_links(workspace_id, file_id)
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_workspace_document_link_source_file
      ON workspace_document_links(workspace_id, source_type, source_id, file_id, file_version_id, link_type)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS uq_workspace_document_link_source_file');
    await queryRunner.query('DROP INDEX IF EXISTS idx_workspace_document_links_file');
    await queryRunner.query('DROP INDEX IF EXISTS idx_workspace_document_links_source');
    await queryRunner.query('DROP TABLE IF EXISTS workspace_document_links');
  }
}
