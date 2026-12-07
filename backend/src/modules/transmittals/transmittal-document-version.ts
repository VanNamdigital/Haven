/**
 * A transmittal may accept an omitted version while it is a draft, but it must
 * always resolve to one concrete FileVersion before the document is persisted
 * or the transmittal is issued.
 */
export function resolvePinnedFileVersionId(
  requestedFileVersionId: string | undefined | null,
  currentFileVersionId: string | undefined | null,
): string | null {
  return requestedFileVersionId ?? currentFileVersionId ?? null;
}
