/**
 * Injection token for append-only audit recording. Querying and exporting the
 * audit log are intentionally not part of this write-side platform port.
 */
export const AUDIT_SINK = Symbol('platform.audit-sink');

export type AuditEntry = Readonly<{
  workspaceId: string | null;
  userId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  details?: Record<string, unknown>;
}>;

export interface AuditSink {
  log(entry: AuditEntry, manager?: unknown): Promise<void>;
}
