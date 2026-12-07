/**
 * E-Sign connector contract (Phase 3).
 * Providers: mock | docusign | adobe_sign | viettel_ca.
 */
export interface ESignRequest {
  envelopeId: string;
  documentName: string;
  documentContentBase64: string;
  signerEmail: string;
  signerName: string;
  providerConfig: Record<string, unknown>;
}

export interface ESignResult {
  ok: boolean;
  externalEnvelopeId?: string;
  signingUrl?: string;
  error?: string;
}

export interface ESignStatus {
  envelopeId: string;
  status: 'SENT' | 'SIGNED' | 'DECLINED' | 'VOIDED' | 'ERROR';
  signedAt?: Date;
  raw?: unknown;
}

export interface IEsignConnector {
  assertConfigured?(): void;
  findByTransactionId?(transactionId: string): Promise<string | null>;
  readonly provider: string;
  createAndSend(req: ESignRequest): Promise<ESignResult>;
  getStatus(externalEnvelopeId: string): Promise<ESignStatus>;
  voidEnvelope(externalEnvelopeId: string, reason: string): Promise<boolean>;
  getSignedDocument?(externalEnvelopeId: string): Promise<Buffer>;
}
