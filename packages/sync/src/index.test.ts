import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index';

describe('@homecad/sync', () => {
  it('exposes its name', () => {
    expect(PACKAGE_NAME).toBe('@homecad/sync');
  });
});

import { readLinkHash } from './auth';
describe('the sign-in link', () => {
  it('reads the session the link brings back', () => {
    expect(
      readLinkHash('#access_token=a1&refresh_token=r1&expires_in=3600&type=magiclink'),
    ).toEqual({
      kind: 'session',
      accessToken: 'a1',
      refreshToken: 'r1',
    });
  });
  it('explains an expired link and ignores ordinary routes', () => {
    const r = readLinkHash(
      '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
    );
    expect(r?.kind).toBe('error');
    expect(r && 'message' in r && r.message).toMatch(/expired/);
    expect(readLinkHash('#/lists/abc')).toBeNull();
    expect(readLinkHash('')).toBeNull();
  });
});
