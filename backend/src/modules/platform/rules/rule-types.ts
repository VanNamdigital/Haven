export type RuleContext = {
  resourceType: 'FILE' | 'FILE_VERSION' | 'FOLDER' | 'TRANSMITTAL';
  action: 'create' | 'rename' | 'supersede' | 'transition' | 'publish' | 'update_metadata';
  fileName?: string;
  extension?: string;
  mimeType?: string;
  sizeBytes?: number;
  metadata: Record<string, unknown>;
  actorId: string;
  workspaceId: string;
};

export type RuleViolation = {
  ruleKey: string;
  field: string | null;
  severity: 'WARNING' | 'BLOCK';
  code: string;
  message: string;
};

export type RuleResult = {
  ok: boolean;
  violations: RuleViolation[];
};

export type ValidationRuleDefLike = {
  key: string;
  label?: string;
  kind: 'naming' | 'extension' | 'mime' | 'metadata' | 'size' | 'custom';
  severity: 'WARNING' | 'BLOCK';
  pattern?: string;
  extensions?: string[];
  mimes?: string[];
  metadataKey?: string;
  config?: Record<string, unknown>;
  message?: string;
};
