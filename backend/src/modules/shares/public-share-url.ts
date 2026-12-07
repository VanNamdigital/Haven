export function buildPublicShareUrl(token: string, webPublicUrl?: string): string {
  const origin = webPublicUrl?.replace(/\/$/, '') ?? '';
  return `${origin}/public/${encodeURIComponent(token)}`;
}

export function buildPublicDownloadUrl(token: string): string {
  return `/public/${encodeURIComponent(token)}/download`;
}
