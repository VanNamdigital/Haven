import { describe, expect, it } from '@jest/globals';
import { MockEsignConnector, DocuSignConnector } from './mock-esign-connector';

describe('MockEsignConnector', () => {
  it('creates, sends, and reports SIGNED', async () => {
    const connector = new MockEsignConnector();
    const result = await connector.createAndSend({
      envelopeId: 'env-1',
      documentName: 'doc.pdf',
      documentContentBase64: 'YQ==',
      signerEmail: 'a@b.c',
      signerName: 'A',
      providerConfig: {},
    });
    expect(result.ok).toBe(true);
    expect(result.externalEnvelopeId).toBe('mock-env-1');

    const status = await connector.getStatus('mock-env-1');
    expect(status.status).toBe('SIGNED');
    expect(status.signedAt).toBeInstanceOf(Date);
  });

  it('voids an envelope', async () => {
    const connector = new MockEsignConnector();
    await connector.createAndSend({
      envelopeId: 'env-2',
      documentName: 'doc.pdf',
      documentContentBase64: 'YQ==',
      signerEmail: 'a@b.c',
      signerName: 'A',
      providerConfig: {},
    });
    const ok = await connector.voidEnvelope('mock-env-2', 'cancelled');
    expect(ok).toBe(true);
    const status = await connector.getStatus('mock-env-2');
    expect(status.status).toBe('VOIDED');
  });
});

describe('DocuSignConnector stub', () => {
  it('reports not configured', async () => {
    const connector = new DocuSignConnector();
    const result = await connector.createAndSend({
      envelopeId: 'e',
      documentName: 'd',
      documentContentBase64: 'x',
      signerEmail: 'a@b.c',
      signerName: 'A',
      providerConfig: {},
    });
    expect(result.ok).toBe(false);
  });
});
