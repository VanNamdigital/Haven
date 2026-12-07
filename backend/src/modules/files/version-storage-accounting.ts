/** Staging was never charged; a recorded scan rejection already released quota. */
export function chargedVersionBytes(versions: ReadonlyArray<{ storageKey: string; sizeBytes: string; quotaReleasedAt?: Date | null }>): bigint {
  return versions.reduce((sum, version) => sum + (version.storageKey.startsWith('staging/') || version.quotaReleasedAt ? 0n : BigInt(version.sizeBytes)), 0n);
}
