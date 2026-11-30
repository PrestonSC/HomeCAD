import { describe, expect, it } from 'vitest';
import {
  checkForUpdate,
  compareVersions,
  parseUpdateSettings,
  parseVersion,
  RELEASES_PAGE,
} from './update-check';

const reply =
  (status: number, body: unknown = {}) =>
  async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });

describe('versions', () => {
  it('parse with or without a v, ignoring a suffix', () => {
    expect(parseVersion('v1.2.3')).toEqual([1, 2, 3]);
    expect(parseVersion('1.2.3-beta.1')).toEqual([1, 2, 3]);
    expect(parseVersion('latest')).toBeNull();
  });
  it('compare by number, not by text', () => {
    expect(compareVersions('v1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0', 'v1.0.0')).toBe(0);
    expect(compareVersions('0.9.0', '1.0.0')).toBeLessThan(0);
    expect(compareVersions('junk', '1.0.0')).toBe(0);
  });
});

describe('checkForUpdate', () => {
  it('offers a newer release with its notes', async () => {
    const r = await checkForUpdate(
      '1.0.0',
      reply(200, {
        tag_name: 'v1.1.0',
        html_url: 'https://github.com/PrestonSC/HomeCAD/releases/tag/v1.1.0',
        body: 'Fixes\n- a thing',
      }),
    );
    expect(r).toMatchObject({ kind: 'available', version: '1.1.0', current: '1.0.0' });
    expect((r as { notes: string }).notes).toContain('a thing');
  });
  it('says current when the release is the same or older, or none exists yet', async () => {
    expect((await checkForUpdate('1.1.0', reply(200, { tag_name: 'v1.1.0' }))).kind).toBe(
      'current',
    );
    expect((await checkForUpdate('2.0.0', reply(200, { tag_name: 'v1.1.0' }))).kind).toBe(
      'current',
    );
    expect((await checkForUpdate('1.0.0', reply(404))).kind).toBe('current');
  });
  it('never offers a link that is not on GitHub', async () => {
    const r = await checkForUpdate(
      '1.0.0',
      reply(200, { tag_name: 'v1.1.0', html_url: 'https://evil.example/x' }),
    );
    expect((r as { url: string }).url).toBe(RELEASES_PAGE);
  });
  it('reports a failure instead of throwing', async () => {
    expect((await checkForUpdate('1.0.0', reply(500))).kind).toBe('error');
    expect(
      (
        await checkForUpdate('1.0.0', async () => {
          throw new Error('offline');
        })
      ).kind,
    ).toBe('error');
    expect((await checkForUpdate('1.0.0', reply(200, { tag_name: 'nightly' }))).kind).toBe('error');
  });
});

describe('settings', () => {
  it('check on start is off unless it was turned on', () => {
    expect(parseUpdateSettings(null).checkOnStart).toBe(false);
    expect(parseUpdateSettings('{broken').checkOnStart).toBe(false);
    expect(parseUpdateSettings('{"checkOnStart":true}').checkOnStart).toBe(true);
  });
});
