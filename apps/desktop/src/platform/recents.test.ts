import { describe, expect, it } from 'vitest';
import {
  addRecent,
  deserializeRecents,
  MAX_RECENTS,
  parseRecents,
  removeRecent,
  serializeRecents,
} from './recents';
import type { RecentFile } from './types';

const r = (
  id: string,
  at = '2026-11-29T12:00:00Z',
  extra: Partial<RecentFile> = {},
): RecentFile => ({
  ref: { id, name: `${id}.hcad`, path: `/p/${id}.hcad` },
  openedAt: at,
  ...extra,
});

describe('recents list', () => {
  it('puts the newest first', () => {
    expect(addRecent([r('a'), r('b')], r('c')).map((x) => x.ref.id)).toEqual(['c', 'a', 'b']);
  });
  it('moves a reopened file to the top instead of duplicating it', () => {
    const list = addRecent([r('a'), r('b'), r('c')], r('c', '2026-12-01T00:00:00Z'));
    expect(list.map((x) => x.ref.id)).toEqual(['c', 'a', 'b']);
    expect(list[0]!.openedAt).toBe('2026-12-01T00:00:00Z');
  });
  it('caps the list', () => {
    let list: RecentFile[] = [];
    for (let i = 0; i < 25; i++) list = addRecent(list, r(`f${i}`));
    expect(list).toHaveLength(MAX_RECENTS);
    expect(list[0]!.ref.id).toBe('f24');
    expect(addRecent([r('a'), r('b'), r('c')], r('d'), 2).map((x) => x.ref.id)).toEqual(['d', 'a']);
  });
  it('removes by id and ignores unknown ids', () => {
    expect(removeRecent([r('a'), r('b')], 'a').map((x) => x.ref.id)).toEqual(['b']);
    const list = [r('a')];
    expect(removeRecent(list, 'zzz')).toEqual(list);
  });
  it('does not mutate its input', () => {
    const list = Object.freeze([r('a')]);
    expect(() => addRecent(list, r('b'))).not.toThrow();
    expect(() => removeRecent(list, 'a')).not.toThrow();
  });
});

describe('persistence is defensive', () => {
  it('round-trips', () => {
    const list = [r('a', undefined, { projectName: 'Lake house' }), r('b')];
    expect(deserializeRecents(serializeRecents(list))).toEqual(list);
  });
  it.each([
    null,
    undefined,
    5,
    'x',
    {},
    [null],
    [1],
    [{}],
    [{ ref: {} }],
    [{ ref: { id: 'a' }, openedAt: 'x' }],
    [{ ref: { id: 'a', name: 'n' } }],
  ])('drops malformed entries: %j', (raw) => {
    expect(parseRecents(raw)).toEqual([]);
  });
  it('keeps the good entries next to bad ones', () => {
    expect(parseRecents([null, r('a'), { nope: 1 }, r('b')]).map((x) => x.ref.id)).toEqual([
      'a',
      'b',
    ]);
  });
  it('survives corrupt bytes and missing files', () => {
    expect(deserializeRecents(null)).toEqual([]);
    expect(deserializeRecents(new TextEncoder().encode('{not json'))).toEqual([]);
    expect(deserializeRecents(new Uint8Array([0xff, 0xfe]))).toEqual([]);
  });
  it('never returns more than the cap', () => {
    expect(parseRecents(Array.from({ length: 50 }, (_, i) => r(`f${i}`)))).toHaveLength(
      MAX_RECENTS,
    );
  });
});
