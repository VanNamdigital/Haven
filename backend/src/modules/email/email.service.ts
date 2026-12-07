import { Injectable, Logger, Optional, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Interval } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';

type EmailPayload = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  tags?: string[];
  notificationId?: string;
};

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: Transporter | null = null;

  constructor(private readonly configService: ConfigService, @Optional() private readonly db?: DataSource) {}

  private getTransporter(): Transporter | null {
    const host = this.configService.get<string>('app.smtpHost') ?? '';
    if (!host) {
      return null;
    }
    if (this.transporter) {
      return this.transporter;
    }

    const user = this.configService.get<string>('app.smtpUser') ?? '';
    const pass = this.configService.get<string>('app.smtpPassword') ?? '';
    this.transporter = createTransport({
      host,
      port: this.configService.get<number>('app.smtpPort') ?? 25,
      secure: this.configService.get<boolean>('app.smtpSecure') === true,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      auth: user ? { user, pass } : undefined,
    });
    return this.transporter;
  }

  async verifyProvider(): Promise<string> {
    const transporter = this.getTransporter();
    if (transporter) {
      await transporter.verify();
      return 'smtp:ok';
    }
    if (!this.configService.get<string>('app.emailWebhookUrl')) return 'missing';
    const url = this.configService.get<string>('EMAIL_WEBHOOK_HEALTH_URL');
    if (!url) return 'webhook:health_not_configured';
    const response = await fetch(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(5000) });
    await response.body?.cancel();
    return response.ok ? 'webhook:ok' : 'webhook:unavailable';
  }

  async send(payload: EmailPayload): Promise<'queued' | 'sent'> {
    if (Buffer.byteLength(JSON.stringify(payload)) > 128 * 1024) throw new Error('Email payload exceeds limit.');
    if (!this.db) { await this.deliver(payload); return 'sent'; }
    await this.db.query('INSERT INTO email_outbox(payload) VALUES($1::jsonb)', [JSON.stringify(payload)]);
    return 'queued';
  }

  @Interval(30_000)
  async processOutbox(): Promise<void> {
    if (!this.db || !this.configService.get<boolean>('app.jobWorkerEnabled')) return;
    const tasks: { id: string }[] = await this.db.query("SELECT id FROM email_outbox WHERE status IN ('PENDING','BLOCKED','FAILED') AND attempts<8 AND next_attempt_at<=now() ORDER BY created_at LIMIT 20");
    for (const task of tasks) {
      await this.db.transaction(async manager => {
        const [row] = await manager.query("SELECT * FROM email_outbox WHERE id=$1 AND status<>'SENT' AND attempts<8 AND next_attempt_at<=now() FOR UPDATE SKIP LOCKED", [task.id]);
        if (!row) return;
        if (!this.configService.get<string>('app.smtpHost') && !this.configService.get<string>('app.emailWebhookUrl')) {
          await manager.query("UPDATE email_outbox SET status='BLOCKED',last_error='Email provider is not configured.',next_attempt_at=now()+interval '10 minutes' WHERE id=$1", [task.id]); return;
        }
        try {
          await this.deliver(row.payload, task.id);
          await manager.query("UPDATE email_outbox SET status='SENT',sent_at=now(),last_error=NULL WHERE id=$1", [task.id]);
          if (row.payload.notificationId) await manager.query(`UPDATE notifications SET data=jsonb_set(data,'{delivery}',COALESCE(data->'delivery','{}'::jsonb)||jsonb_build_object('email',jsonb_build_object('status','sent','updatedAt',now())),true) WHERE id=$1`, [row.payload.notificationId]);
        } catch {
          await manager.query("UPDATE email_outbox SET status='FAILED',attempts=attempts+1,last_error='Email delivery failed; retry is retained.',next_attempt_at=now()+($2*interval '1 second') WHERE id=$1", [task.id, Math.min(3600, 30 * 2 ** row.attempts)]);
        }
      }).catch(() => this.logger.warn('Email outbox transaction failed; delivery remains tracked.'));
    }
  }

  private async deliver(payload: EmailPayload, messageId?: string): Promise<void> {
    const webhookUrl = this.configService.get<string>('app.emailWebhookUrl') ?? '';
    const from = this.configService.get<string>('app.emailFrom') ?? 'DMS Cloud Workspace <no-reply@dms.local>';
    const transporter = this.getTransporter();

    if (transporter) {
      await transporter.sendMail({
        ...(messageId ? { messageId: `<${messageId}@haven-workspace.local>` } : {}),
        from,
        to: payload.to,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
        headers: payload.tags?.length ? { 'X-DMS-Tags': payload.tags.join(',') } : undefined,
      });
      return;
    }

    if (!webhookUrl) {
      throw new ServiceUnavailableException('Email provider is not configured.');
    }

    const response = await fetch(webhookUrl, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'Content-Type': 'application/json',
        ...(messageId ? { 'Idempotency-Key': messageId } : {}),
      },
      body: JSON.stringify({
        from,
        to: payload.to, subject: payload.subject, text: payload.text, html: payload.html, tags: payload.tags,
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`Email webhook failed with ${response.status}: ${body.slice(0, 500)}`);
    }
  }

  async sendNewLoginAlert(input: {
    to: string;
    name: string;
    ipAddress: string | null;
    userAgent: string | null;
    occurredAt: Date;
  }): Promise<void> {
    const location = input.ipAddress ?? 'unknown IP';
    const device = input.userAgent ?? 'unknown device';
    await this.send({
      to: input.to,
      subject: 'New sign-in to DMS Cloud Workspace',
      text: [
        `Hello ${input.name},`,
        '',
        `A new sign-in was recorded for your DMS Cloud Workspace account at ${input.occurredAt.toISOString()}.`,
        `IP address: ${location}`,
        `Device: ${device}`,
        '',
        'If this was not you, contact your administrator and revoke the session.',
      ].join('\n'),
      tags: ['security', 'new-login'],
    });
  }
}
