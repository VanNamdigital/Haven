import { MigrationInterface, QueryRunner } from 'typeorm';

export class FileAcl1870000000000 implements MigrationInterface {
  name = 'FileAcl1870000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE file_acls (
        id uuid NOT NULL DEFAULT uuid_generate_v4(),
        workspace_id uuid NOT NULL,
        resource_type varchar(12) NOT NULL,
        resource_id uuid NOT NULL,
        principal_type varchar(8) NOT NULL,
        principal_id uuid NOT NULL,
        permission varchar(24) NOT NULL,
        type varchar(8) NOT NULL DEFAULT 'allow',
        inherited_from uuid DEFAULT NULL,
        expires_at timestamptz DEFAULT NULL,
        created_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT pk_file_acls PRIMARY KEY (id),
        CONSTRAINT fk_file_acls_workspace FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
        CONSTRAINT fk_file_acls_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
        CONSTRAINT fk_file_acls_inherited_from FOREIGN KEY (inherited_from) REFERENCES file_acls(id) ON DELETE SET NULL
      )
    `);
    await queryRunner.query(`CREATE INDEX idx_file_acls_resource ON file_acls(workspace_id, resource_type, resource_id)`);
    await queryRunner.query(`CREATE INDEX idx_file_acls_principal ON file_acls(workspace_id, principal_type, principal_id)`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX idx_file_acls_principal`);
    await queryRunner.query(`DROP INDEX idx_file_acls_resource`);
    await queryRunner.query(`DROP TABLE file_acls`);
  }
}
