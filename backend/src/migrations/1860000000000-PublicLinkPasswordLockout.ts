import { MigrationInterface, QueryRunner } from 'typeorm';

export class PublicLinkPasswordLockout1860000000000 implements MigrationInterface {
  name = 'PublicLinkPasswordLockout1860000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE public_links ADD COLUMN failed_password_attempts integer NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE public_links ADD COLUMN locked_until timestamptz DEFAULT NULL`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE public_links DROP COLUMN locked_until`);
    await queryRunner.query(`ALTER TABLE public_links DROP COLUMN failed_password_attempts`);
  }
}
