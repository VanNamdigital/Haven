import { MigrationInterface, QueryRunner } from 'typeorm';

export class WorkspaceSharingPolicy1730000000000 implements MigrationInterface {
  name = 'WorkspaceSharingPolicy1730000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE workspaces
      ADD COLUMN IF NOT EXISTS sharing_policy jsonb NOT NULL DEFAULT '{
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
      }'::jsonb;
    `);

    await queryRunner.query(`
      UPDATE workspaces
      SET sharing_policy = '{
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
      }'::jsonb || sharing_policy
      WHERE sharing_policy IS NOT NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE workspaces
      DROP COLUMN IF EXISTS sharing_policy;
    `);
  }
}
