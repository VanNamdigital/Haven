import { Injectable } from '@nestjs/common';
import type {
  ESignRequest,
  ESignResult,
  ESignStatus,
  IEsignConnector,
} from './esign-connector.interface';

/**
 * In-process mock connector for tests and demos. Instantly reports SIGNED.
 */
@Injectable()
export class MockEsignConnector implements IEsignConnector {
  readonly provider = 'mock';
  private readonly envelopes = new Map<
    string,
    { request: ESignRequest; signedAt: Date; voided: boolean }
  >();

  async createAndSend(req: ESignRequest): Promise<ESignResult> {
    this.envelopes.set(req.envelopeId, {
      request: req,
      signedAt: new Date(),
      voided: false,
    });
    return {
      ok: true,
      externalEnvelopeId: `mock-${req.envelopeId}`,
      signingUrl: `https://mock.esign.local/sign/${req.envelopeId}`,
    };
  }

  async getStatus(externalEnvelopeId: string): Promise<ESignStatus> {
    const key = externalEnvelopeId.replace(/^mock-/, '');
    const row = this.envelopes.get(key);
    if (!row || row.voided) {
      return { envelopeId: externalEnvelopeId, status: 'VOIDED' };
    }
    return {
      envelopeId: externalEnvelopeId,
      status: 'SIGNED',
      signedAt: row.signedAt,
    };
  }

  async voidEnvelope(externalEnvelopeId: string, _reason?: string): Promise<boolean> {
    void _reason;
    const key = externalEnvelopeId.replace(/^mock-/, '');
    const row = this.envelopes.get(key);
    if (row) row.voided = true;
    return true;
  }
}

export { DocuSignConnector } from './docusign-connector';
