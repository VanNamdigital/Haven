import { JWTPayload } from 'jose';

export function isAcceptedTokenAudience(payload: JWTPayload, audience: string): boolean {
  const tokenAudiences = Array.isArray(payload.aud)
    ? payload.aud
    : typeof payload.aud === 'string'
      ? [payload.aud]
      : [];
  const authorizedParty = typeof payload.azp === 'string' ? payload.azp : undefined;

  return tokenAudiences.includes(audience) || authorizedParty === audience;
}
