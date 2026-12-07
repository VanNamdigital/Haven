import { MigrationInterface, QueryRunner } from 'typeorm';

export class PlatformTransactionalOutbox1930000000000 implements MigrationInterface {
  name = 'PlatformTransactionalOutbox1930000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE platform_outbox_events (
        id uuid PRIMARY KEY,
        event_key varchar(120) NOT NULL,
        envelope jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE platform_event_deliveries (
        event_id uuid NOT NULL REFERENCES platform_outbox_events(id) ON DELETE CASCADE,
        subscriber varchar(160) NOT NULL,
        status varchar(16) NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING', 'DELIVERED', 'DEAD_LETTER')),
        attempts integer NOT NULL DEFAULT 0,
        available_at timestamptz NOT NULL DEFAULT now(),
        delivered_at timestamptz,
        last_error varchar(256),
        PRIMARY KEY (event_id, subscriber)
      );
      CREATE INDEX platform_event_deliveries_pending
        ON platform_event_deliveries (available_at) WHERE status = 'PENDING';
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const rows: { count: string }[] = await queryRunner.query(
      `SELECT count(*)::text AS count FROM platform_event_deliveries WHERE status <> 'DELIVERED'`,
    );
    if (Number(rows[0]?.count) > 0) {
      throw new Error('Cannot remove outbox while pending or dead-letter deliveries exist.');
    }
    const events: { count: string }[] = await queryRunner.query(
      `SELECT count(*)::text AS count FROM platform_outbox_events`,
    );
    if (Number(events[0]?.count) > 0) {
      throw new Error('Cannot remove outbox while event history exists.');
    }
    await queryRunner.query('DROP TABLE platform_event_deliveries; DROP TABLE platform_outbox_events');
  }
}
