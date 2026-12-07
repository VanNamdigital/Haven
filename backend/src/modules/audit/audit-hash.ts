import { createHash } from 'node:crypto';

export type AuditHashPayload = {
  prevHash: string | null;
  workspaceId: string | null;
  userId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  details: Record<string, unknown>;
  timestamp: string;
  ipAddress?: string | null;
  userAgent?: string | null;
};

// JSONB does not retain object-key insertion order. Normalize JSON first so
// Dates, undefined and non-finite numbers have the same representation on read.
export function canonicalJson(value: unknown): string {
  const normalized: unknown = JSON.parse(JSON.stringify(value));
  const serialize = (item: unknown): string => {
    if (Array.isArray(item)) return `[${item.map(serialize).join(',')}]`;
    if (item !== null && typeof item === 'object') {
      const object = item as Record<string, unknown>;
      return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${serialize(object[key])}`).join(',')}}`;
    }
    return JSON.stringify(item);
  };
  return serialize(normalized);
}

export function auditHash(payload: AuditHashPayload, version: number): string {
  if (version !== 1 && version !== 2) throw new Error(`Unsupported audit hash version: ${version}`);
  const { ipAddress, userAgent, ...legacy } = payload;
  const serialized = version === 1 ? JSON.stringify(legacy) : canonicalJson({ hashVersion: 2, ...legacy, ipAddress: ipAddress ?? null, userAgent: userAgent ?? null });
  return createHash('sha256').update(serialized).digest('hex');
}
