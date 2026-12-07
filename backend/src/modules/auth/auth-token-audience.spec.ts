import { describe, expect, it } from '@jest/globals';
import { isAcceptedTokenAudience } from './auth-token-audience';

describe('auth token audience acceptance', () => {
  it('accepts a token whose aud contains the configured API audience', () => {
    expect(isAcceptedTokenAudience({ aud: ['account', 'dms-api'], azp: 'dms-web' }, 'dms-api')).toBe(true);
  });

  it('accepts a first-party direct-grant token whose azp is the configured API client', () => {
    expect(isAcceptedTokenAudience({ aud: 'account', azp: 'dms-api' }, 'dms-api')).toBe(true);
  });

  it('rejects a token that targets neither the configured API audience nor client', () => {
    expect(isAcceptedTokenAudience({ aud: 'account', azp: 'dms-web' }, 'dms-api')).toBe(false);
  });
});
