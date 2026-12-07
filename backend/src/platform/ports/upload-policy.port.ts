/**
 * Neutral upload-policy port. Drive Core (files/) depends only on this contract —
 * never on platform/presets or platform/rules (arch-guard enforced).
 */
export const UPLOAD_POLICY_PORT = 'UPLOAD_POLICY_PORT';

export type UploadPolicyViolation = {
  ruleKey: string;
  field: string | null;
  severity: 'WARNING' | 'BLOCK';
  code: string;
  message: string;
};

export type UploadPolicyCheckInput = {
  workspaceId: string;
  fileId: string;
  fileName: string;
  extension?: string;
  mimeType?: string;
  sizeBytes?: number;
  metadata?: Record<string, unknown>;
  actorId: string;
  action?: 'create' | 'rename' | 'update_metadata';
};

export type UploadPolicyCheckResult = {
  ok: boolean;
  violations: UploadPolicyViolation[];
};

export interface UploadPolicyPort {
  check(input: UploadPolicyCheckInput): Promise<UploadPolicyCheckResult>;
}
