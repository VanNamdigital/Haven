import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ProjectDirectory2160000000000 implements MigrationInterface {
  name = 'ProjectDirectory2160000000000';
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE project_organizations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        code varchar(64) NOT NULL, name varchar(255) NOT NULL, project_role varchar(128) NOT NULL,
        is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE(workspace_id,code), UNIQUE(workspace_id,id));
      CREATE TABLE project_teams (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        organization_id uuid NOT NULL, code varchar(64) NOT NULL, name varchar(255) NOT NULL, discipline varchar(128) NOT NULL,
        is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE(workspace_id,code), UNIQUE(workspace_id,id),
        FOREIGN KEY(workspace_id,organization_id) REFERENCES project_organizations(workspace_id,id) DEFERRABLE INITIALLY DEFERRED);
      CREATE INDEX idx_project_team_organization ON project_teams(workspace_id,organization_id);
      CREATE TABLE project_team_members (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL, team_id uuid NOT NULL, user_id uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(team_id,user_id),
        FOREIGN KEY(workspace_id,team_id) REFERENCES project_teams(workspace_id,id) ON DELETE CASCADE,
        FOREIGN KEY(workspace_id,user_id) REFERENCES workspace_members(workspace_id,user_id) ON DELETE CASCADE);
      CREATE INDEX idx_project_team_member_user ON project_team_members(workspace_id,user_id);
    `);
  }
  async down(): Promise<void> {
    throw new Error(
      'Project directory contains participant and responsibility records; export them before a reviewed rollback.',
    );
  }
}
