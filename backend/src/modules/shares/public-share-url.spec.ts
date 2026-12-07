import { describe, expect, it } from '@jest/globals';
import { buildPublicDownloadUrl, buildPublicShareUrl } from './public-share-url';

describe('public share URLs', () => {
  it('uses a same-origin relative landing URL when no web origin is configured', () => {
    expect(buildPublicShareUrl('token-1')).toBe('/public/token-1');
  });

  it('uses the configured web origin for split-host deployments', () => {
    expect(buildPublicShareUrl('token-1', 'https://haven.example/')).toBe('https://haven.example/public/token-1');
  });

  it('encodes token path data for landing and download routes', () => {
    expect(buildPublicShareUrl('token/unsafe')).toBe('/public/token%2Funsafe');
    expect(buildPublicDownloadUrl('token/unsafe')).toBe('/public/token%2Funsafe/download');
  });
});
