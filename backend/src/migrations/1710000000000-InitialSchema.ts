import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1710000000000 implements MigrationInterface {
  name = 'InitialSchema1710000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto"');
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS "pg_trgm"');

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        keycloak_id varchar(128) NOT NULL UNIQUE,
        email varchar(255) NOT NULL UNIQUE,
        name varchar(255) NOT NULL,
        preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
        status varchar(24) NOT NULL DEFAULT 'active',
        locked_at timestamptz NULL,
        deactivated_at timestamptz NULL,
        storage_quota_bytes bigint NOT NULL DEFAULT 5368709120,
        storage_used_bytes bigint NOT NULL DEFAULT 0,
        team_id varchar(128) NULL,
        team_quota_bytes bigint NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS workspaces (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(120) NOT NULL UNIQUE,
        type varchar(24) NOT NULL,
        description varchar(1000) NOT NULL DEFAULT '',
        storage_quota_bytes bigint NOT NULL DEFAULT 10737418240,
        storage_used_bytes bigint NOT NULL DEFAULT 0,
        quota_limit_bytes bigint NULL,
        avatar_url varchar(1000) NULL,
        color varchar(24) NOT NULL DEFAULT '#0f6cbd',
        tags text[] NOT NULL DEFAULT '{}',
        visibility varchar(24) NOT NULL DEFAULT 'private',
        default_member_role varchar(24) NOT NULL DEFAULT 'viewer',
        allow_member_invite boolean NOT NULL DEFAULT false,
        allow_public_share_link boolean NOT NULL DEFAULT true,
        is_archived boolean NOT NULL DEFAULT false,
        archived_at timestamptz NULL,
        last_activity_at timestamptz NULL,
        allowed_extensions text[] NOT NULL DEFAULT '{}',
        denied_extensions text[] NOT NULL DEFAULT '{}',
        allowed_mime_types text[] NOT NULL DEFAULT '{}',
        denied_mime_types text[] NOT NULL DEFAULT '{}',
        version_retention_mode varchar(24) NOT NULL DEFAULT 'keep_all',
        version_retention_value integer NOT NULL DEFAULT 0,
        default_permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
        sharing_policy jsonb NOT NULL DEFAULT '{
          "allowPublicLinks": true,
          "allowExternalUsers": false,
          "allowAnonymousLinks": true,
          "requireLinkExpiry": false,
          "requireLinkPassword": false,
          "allowPublicDownload": true,
          "allowPublicEdit": false,
          "allowResharing": true,
          "allowedExternalDomains": [],
          "blockedFileExtensions": ["exe", "bat", "cmd", "ps1", "vbs", "scr", "msi"],
          "maxLinkExpiryDays": null
        }'::jsonb,
        retention_policy jsonb NOT NULL DEFAULT '{
          "trashRetentionDays": 30,
          "legalHoldEnabled": false
        }'::jsonb,
        created_by uuid NOT NULL REFERENCES users(id),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS storage_pools (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        pool_type varchar(24) NOT NULL DEFAULT 'personal',
        quota_bytes bigint NOT NULL DEFAULT 5368709120,
        used_bytes bigint NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_storage_pool_owner_type UNIQUE (owner_user_id, pool_type)
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS workspace_members (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role varchar(24) NOT NULL,
        custom_role_id uuid NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_workspace_user UNIQUE (workspace_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_workspace_members_workspace_role ON workspace_members(workspace_id, role);
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS workspace_custom_roles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name varchar(80) NOT NULL,
        description varchar(512) NOT NULL DEFAULT '',
        permissions text[] NOT NULL DEFAULT '{}',
        created_by uuid NOT NULL REFERENCES users(id),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_workspace_custom_role_name UNIQUE (workspace_id, name)
      );
      CREATE INDEX IF NOT EXISTS idx_workspace_custom_roles_workspace ON workspace_custom_roles(workspace_id);

      ALTER TABLE workspace_members
      ADD CONSTRAINT fk_workspace_members_custom_role
      FOREIGN KEY (custom_role_id) REFERENCES workspace_custom_roles(id) ON DELETE SET NULL;
    `).catch(() => undefined);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS folders (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        parent_id uuid NULL REFERENCES folders(id) ON DELETE SET NULL,
        name varchar(255) NOT NULL,
        path varchar(2048) NOT NULL,
        is_deleted boolean NOT NULL DEFAULT false,
        deleted_at timestamptz NULL,
        created_by uuid NOT NULL REFERENCES users(id),
        updated_by uuid NOT NULL REFERENCES users(id),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_folders_workspace_path ON folders(workspace_id, path);
      CREATE INDEX IF NOT EXISTS idx_folders_workspace_parent_name ON folders(workspace_id, parent_id, name);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_folders_active_name ON folders(workspace_id, parent_id, name) WHERE is_deleted = false;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS files (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        folder_id uuid NOT NULL REFERENCES folders(id),
        name varchar(255) NOT NULL,
        extension varchar(32) NOT NULL,
        mime_type varchar(255) NOT NULL,
        size_bytes bigint NOT NULL,
        current_version_id uuid NULL,
        is_deleted boolean NOT NULL DEFAULT false,
        deleted_at timestamptz NULL,
        deleted_by uuid NULL REFERENCES users(id),
        locked_by uuid NULL REFERENCES users(id),
        locked_at timestamptz NULL,
        legal_hold_until timestamptz NULL,
        legal_hold_reason varchar(512) NULL,
        created_by uuid NOT NULL REFERENCES users(id),
        updated_by uuid NOT NULL REFERENCES users(id),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_files_workspace_folder_deleted ON files(workspace_id, folder_id, is_deleted);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_files_active_name ON files(workspace_id, folder_id, name) WHERE is_deleted = false;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS file_versions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        file_id uuid NOT NULL REFERENCES files(id) ON DELETE CASCADE,
        version_number integer NOT NULL,
        storage_key varchar(512) NOT NULL,
        size_bytes bigint NOT NULL,
        mime_type varchar(255) NOT NULL,
        checksum varchar(128) NULL,
        comment varchar(1024) NULL,
        is_current boolean NOT NULL DEFAULT false,
        metadata_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by uuid NOT NULL REFERENCES users(id),
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_file_version_number UNIQUE (file_id, version_number)
      );
      CREATE INDEX IF NOT EXISTS idx_file_versions_file_current ON file_versions(file_id, is_current);
    `);

    await queryRunner.query(`
      ALTER TABLE files
      ADD CONSTRAINT fk_files_current_version
      FOREIGN KEY (current_version_id) REFERENCES file_versions(id)
      DEFERRABLE INITIALLY DEFERRED;
    `).catch(() => undefined);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS file_metadata (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        file_id uuid NOT NULL UNIQUE REFERENCES files(id) ON DELETE CASCADE,
        custom_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        extracted_text text NOT NULL DEFAULT '',
        document_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS tags (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        name varchar(128) NOT NULL,
        parent_id uuid NULL REFERENCES tags(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_tag_workspace_name UNIQUE (workspace_id, name)
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS file_tags (
        file_id uuid NOT NULL REFERENCES files(id) ON DELETE CASCADE,
        tag_id uuid NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY(file_id, tag_id)
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS favorites (
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        file_id uuid NOT NULL REFERENCES files(id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY(user_id, file_id)
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS user_sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        ip_address varchar(64) NULL,
        user_agent varchar(512) NULL,
        token_iat integer NOT NULL,
        token_exp integer NOT NULL,
        keycloak_session_id varchar(128) NULL,
        last_seen_at timestamptz NOT NULL,
        expires_at timestamptz NOT NULL,
        revoked_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_user_sessions_user_revoked ON user_sessions(user_id, revoked_at);
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NULL REFERENCES workspaces(id) ON DELETE SET NULL,
        user_id uuid NULL REFERENCES users(id) ON DELETE SET NULL,
        action varchar(120) NOT NULL,
        resource_type varchar(64) NOT NULL,
        resource_id varchar(128) NOT NULL,
        ip_address varchar(64) NULL,
        user_agent varchar(512) NULL,
        details jsonb NOT NULL DEFAULT '{}'::jsonb,
        prev_hash varchar(128) NULL,
        curr_hash varchar(128) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_audit_workspace_created ON audit_logs(workspace_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_audit_user_created ON audit_logs(user_id, created_at);
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS jobs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        file_id uuid NULL REFERENCES files(id) ON DELETE SET NULL,
        type varchar(64) NOT NULL,
        status varchar(24) NOT NULL DEFAULT 'pending',
        queue_job_id varchar(128) NULL,
        attempts integer NOT NULL DEFAULT 0,
        max_retries integer NOT NULL DEFAULT 3,
        error text NULL,
        progress integer NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_jobs_workspace_created ON jobs(workspace_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_jobs_status_created ON jobs(status, created_at);
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS shares (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        resource_type varchar(12) NOT NULL,
        resource_id uuid NOT NULL,
        granted_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        granted_to uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        permission varchar(24) NOT NULL,
        expires_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_shares_resource ON shares(workspace_id, resource_id);
      CREATE INDEX IF NOT EXISTS idx_shares_granted_to_created ON shares(granted_to, created_at);
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public_links (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        resource_type varchar(12) NOT NULL,
        resource_id uuid NOT NULL,
        token_hash varchar(128) NOT NULL UNIQUE,
        password_hash varchar(128) NULL,
        expires_at timestamptz NULL,
        download_limit integer NULL,
        download_count integer NOT NULL DEFAULT 0,
        is_revoked boolean NOT NULL DEFAULT false,
        created_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type varchar(64) NOT NULL,
        title varchar(255) NOT NULL,
        message varchar(2000) NOT NULL,
        data jsonb NOT NULL DEFAULT '{}'::jsonb,
        read_at timestamptz NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, read_at);
    `);

    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION set_updated_at()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = now();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);

    const updatedAtTables = [
      'users',
      'workspaces',
      'workspace_custom_roles',
      'workspace_members',
      'folders',
      'files',
      'file_metadata',
      'user_sessions',
      'jobs',
    ];

    for (const table of updatedAtTables) {
      await queryRunner.query(`
        DROP TRIGGER IF EXISTS trg_${table}_updated_at ON ${table};
        CREATE TRIGGER trg_${table}_updated_at
        BEFORE UPDATE ON ${table}
        FOR EACH ROW EXECUTE FUNCTION set_updated_at();
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS notifications');
    await queryRunner.query('DROP TABLE IF EXISTS public_links');
    await queryRunner.query('DROP TABLE IF EXISTS shares');
    await queryRunner.query('DROP TABLE IF EXISTS jobs');
    await queryRunner.query('DROP TABLE IF EXISTS audit_logs');
    await queryRunner.query('DROP TABLE IF EXISTS user_sessions');
    await queryRunner.query('DROP TABLE IF EXISTS favorites');
    await queryRunner.query('DROP TABLE IF EXISTS file_tags');
    await queryRunner.query('DROP TABLE IF EXISTS tags');
    await queryRunner.query('DROP TABLE IF EXISTS file_metadata');
    await queryRunner.query('DROP TABLE IF EXISTS file_versions');
    await queryRunner.query('DROP TABLE IF EXISTS files');
    await queryRunner.query('DROP TABLE IF EXISTS folders');
    await queryRunner.query('DROP TABLE IF EXISTS workspace_members');
    await queryRunner.query('DROP TABLE IF EXISTS workspaces');
    await queryRunner.query('DROP TABLE IF EXISTS users');
    await queryRunner.query('DROP FUNCTION IF EXISTS set_updated_at');
  }
}
