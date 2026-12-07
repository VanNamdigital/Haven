import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Universal Search v1 — PostgreSQL FTS + jsonb facets (Phase 4).
 */
export class CreateSearchIndexTables1990000000000 implements MigrationInterface {
  name = 'CreateSearchIndexTables1990000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS search_documents (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        file_id uuid NOT NULL,
        workspace_id uuid NOT NULL,
        file_name text NOT NULL,
        extension varchar(32),
        tags text[] DEFAULT '{}',
        extracted_text text DEFAULT '',
        metadata_json jsonb DEFAULT '{}'::jsonb,
        tsv tsvector,
        created_at timestamptz DEFAULT now(),
        updated_at timestamptz DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_search_documents_tsv
      ON search_documents USING GIN(tsv)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_search_documents_metadata
      ON search_documents USING GIN(metadata_json)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_search_documents_ws
      ON search_documents(workspace_id)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_search_documents_file
      ON search_documents(file_id)
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'fk_search_documents_file'
        ) THEN
          ALTER TABLE search_documents
          ADD CONSTRAINT fk_search_documents_file
          FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION search_documents_tsv_trigger() RETURNS trigger AS $$
      BEGIN
        NEW.tsv :=
          setweight(to_tsvector('simple', coalesce(NEW.file_name, '')), 'A') ||
          setweight(to_tsvector('simple', coalesce(NEW.extracted_text, '')), 'B') ||
          setweight(to_tsvector('simple', coalesce(NEW.metadata_json::text, '')), 'C');
        RETURN NEW;
      END
      $$ LANGUAGE plpgsql;
    `);

    await queryRunner.query(`
      DROP TRIGGER IF EXISTS tsvector_update ON search_documents;
    `);

    await queryRunner.query(`
      CREATE TRIGGER tsvector_update
      BEFORE INSERT OR UPDATE ON search_documents
      FOR EACH ROW EXECUTE FUNCTION search_documents_tsv_trigger();
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER IF EXISTS tsvector_update ON search_documents`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS search_documents_tsv_trigger()`);
    await queryRunner.query(`DROP TABLE IF EXISTS search_documents`);
  }
}
