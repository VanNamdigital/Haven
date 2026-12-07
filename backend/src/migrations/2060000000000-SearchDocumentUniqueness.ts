import { MigrationInterface, QueryRunner } from 'typeorm';

export class SearchDocumentUniqueness2060000000000 implements MigrationInterface {
  name = 'SearchDocumentUniqueness2060000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // This table is a rebuildable index. Retain the latest indexed row per file;
    // original files, metadata and audit history are never modified here.
    await queryRunner.query('LOCK TABLE search_documents IN ACCESS EXCLUSIVE MODE');
    await queryRunner.query(`DELETE FROM search_documents WHERE id IN (
      SELECT id FROM (
        SELECT id, row_number() OVER (
          PARTITION BY file_id ORDER BY updated_at DESC, created_at DESC, id DESC
        ) AS duplicate_rank FROM search_documents
      ) AS ranked WHERE duplicate_rank > 1
    )`);
    await queryRunner.query('CREATE UNIQUE INDEX uq_search_documents_file ON search_documents(file_id)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX uq_search_documents_file');
  }
}
