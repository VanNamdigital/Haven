import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ESignRequest, ESignResult, ESignStatus, IEsignConnector } from './esign-connector.interface';

/** OAuth credentials are server secrets; preset configuration cannot supply URLs or tokens. */
@Injectable()
export class DocuSignConnector implements IEsignConnector {
  readonly provider = 'docusign';
  constructor(private readonly config: ConfigService = new ConfigService()) {}
  assertConfigured(): void { this.settings(); }
  private settings(): { base: string; token: string; callback: string } {
    const base = this.config.get<string>('DOCUSIGN_BASE_URL') ?? '';
    const account = this.config.get<string>('DOCUSIGN_ACCOUNT_ID') ?? '';
    const token = this.config.get<string>('DOCUSIGN_ACCESS_TOKEN') ?? '';
    const url = new URL(base || 'https://invalid.local');
    if (!token || !/^[0-9a-f-]{36}$/i.test(account) || url.protocol !== 'https:' || !/^(demo|[a-z]+\d*)\.docusign\.net$/.test(url.hostname) || url.username || url.password || url.port || url.search || url.hash || !/^\/?(?:restapi)?\/?$/.test(url.pathname)) {
      throw new ServiceUnavailableException({ errorCode: 'ESIGN_PROVIDER_NOT_CONFIGURED', message: 'DocuSign server credentials are not configured.' });
    }
    const callback = this.config.get<string>('DOCUSIGN_CALLBACK_URL') ?? '';
    if (callback && (!callback.startsWith('https://') || !this.config.get<string>('DOCUSIGN_CONNECT_HMAC_SECRET'))) throw new ServiceUnavailableException('DocuSign callback requires HTTPS and an HMAC secret.');
    return { base: `${url.origin}/restapi/v2.1/accounts/${account}`, token, callback };
  }
  private async request(route: string, method = 'GET', body?: unknown): Promise<Response> {
    const settings = this.settings();
    const response = await fetch(`${settings.base}${route}`, { method, headers: { Authorization: `Bearer ${settings.token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000), redirect: 'error' });
    if (!response.ok) throw new ServiceUnavailableException({ errorCode: 'ESIGN_PROVIDER_ERROR', message: `DocuSign request failed (${response.status}).` });
    return response;
  }
  async createAndSend(req: ESignRequest): Promise<ESignResult> {
    let settings;
    try { settings = this.settings(); } catch { return { ok: false, error: 'DocuSign connector is not configured in this environment.' }; }
    const response = await this.request('/envelopes', 'POST', {
      emailSubject: req.documentName.slice(0, 100), status: 'sent', transactionId: req.envelopeId,
      documents: [{ documentBase64: req.documentContentBase64, name: req.documentName, fileExtension: 'pdf', documentId: '1' }],
      recipients: { signers: [{ email: req.signerEmail, name: req.signerName, recipientId: '1', routingOrder: '1' }] },
      ...(settings.callback ? { eventNotification: { url: settings.callback, requireAcknowledgment: 'true', includeHMAC: 'true', envelopeEvents: [{ envelopeEventStatusCode: 'completed' }, { envelopeEventStatusCode: 'declined' }, { envelopeEventStatusCode: 'voided' }], eventData: { version: 'restv2.1', format: 'json' } } } : {}),
    });
    const data = await response.json() as { envelopeId?: string };
    if (!data.envelopeId || !/^[0-9a-f-]{36}$/i.test(data.envelopeId)) throw new ServiceUnavailableException('DocuSign returned an invalid envelope identity.');
    return { ok: true, externalEnvelopeId: data.envelopeId };
  }
  async getStatus(id: string): Promise<ESignStatus> {
    const data = await (await this.request(`/envelopes/${encodeURIComponent(id)}`)).json() as { envelopeId: string; status: string; completedDateTime?: string };
    if (data.envelopeId !== id) throw new ServiceUnavailableException('DocuSign envelope identity mismatch.');
    const status: ESignStatus['status'] = data.status === 'completed' ? 'SIGNED' : data.status === 'declined' ? 'DECLINED' : data.status === 'voided' ? 'VOIDED' : ['sent', 'delivered', 'created'].includes(data.status) ? 'SENT' : 'ERROR';
    const signedAt = data.completedDateTime ? new Date(data.completedDateTime) : undefined;
    if (status === 'SIGNED' && (!signedAt || !Number.isFinite(signedAt.getTime()))) throw new ServiceUnavailableException('DocuSign completion timestamp is missing.');
    return { envelopeId: id, status, signedAt, raw: { envelopeId: id, status: data.status, completedDateTime: data.completedDateTime } };
  }
  async findByTransactionId(transactionId: string): Promise<string | null> {
    if (!/^[0-9a-f-]{36}$/i.test(transactionId)) throw new ServiceUnavailableException('Invalid transaction identity.');
    const data = await (await this.request(`/envelopes?transaction_ids=${encodeURIComponent(transactionId)}`)).json() as { envelopes?: { envelopeId?: string }[] };
    if (!Array.isArray(data.envelopes)) throw new ServiceUnavailableException('Provider reconciliation response is invalid.');
    if (data.envelopes.length > 1) throw new ServiceUnavailableException('Multiple envelopes require manual provider reconciliation.');
    const id = data.envelopes[0]?.envelopeId;
    if (id && !/^[0-9a-f-]{36}$/i.test(id)) throw new ServiceUnavailableException('Provider reconciliation identity is invalid.');
    return id ?? null;
  }
  async getSignedDocument(id: string): Promise<Buffer> {
    const response = await this.request(`/envelopes/${encodeURIComponent(id)}/documents/combined`);
    if (!response.body) throw new ServiceUnavailableException('Signed artifact is missing.');
    const chunks: Uint8Array[] = []; let size = 0;
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      if (size > 64 * 1024 * 1024) throw new ServiceUnavailableException('Signed artifact exceeds 64 MiB.');
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new ServiceUnavailableException('Provider returned an invalid signed PDF.');
    return bytes;
  }
  async voidEnvelope(id: string, reason: string): Promise<boolean> {
    await this.request(`/envelopes/${encodeURIComponent(id)}`, 'PUT', { status: 'voided', voidedReason: reason.slice(0, 1000) }); return true;
  }
}
