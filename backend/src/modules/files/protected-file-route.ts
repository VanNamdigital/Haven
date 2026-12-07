export type ProtectedFileRouteGrant = {
  fileId: string;
  cookieName: string;
  accessToken: string;
  expiresInSeconds: number;
};

const PROTECTED_FILE_ROUTE_COOKIE_PREFIX = 'dms_file_route_';

export function protectedFileRouteCookieName(
  fileId: string,
  route: string,
  mode: 'view' | 'edit' = 'view',
): string {
  const safeFileId = fileId.replace(/[^a-zA-Z0-9]/g, '');
  const safeRoute = route.replace(/[^a-zA-Z0-9]/g, '');
  return `${PROTECTED_FILE_ROUTE_COOKIE_PREFIX}${safeFileId}_${safeRoute}_${mode}`;
}

export function parseCookieHeader(header: string | string[] | undefined): Record<string, string> {
  const value = Array.isArray(header) ? header.join(';') : (header ?? '');
  return value.split(';').reduce<Record<string, string>>((cookies, part) => {
    const [rawName, ...rawValue] = part.trim().split('=');
    if (!rawName || rawValue.length === 0) return cookies;
    cookies[rawName] = decodeURIComponent(rawValue.join('='));
    return cookies;
  }, {});
}

export function bearerTokenFromAuthorizationHeader(header: string | string[] | undefined): string | null {
  const value = Array.isArray(header) ? header[0] : header;
  if (!value) return null;
  const match = /^Bearer\s+(.+)$/i.exec(value.trim());
  return match?.[1] ?? null;
}
