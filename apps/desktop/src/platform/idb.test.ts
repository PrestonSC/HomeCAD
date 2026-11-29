import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { openKv } from './idb';

describe('openKv', () => {
  it('stores, reads and deletes values', async () => {
    const kv = await openKv(new IDBFactory());
    expect(await kv.get('a')).toBeUndefined();
    await kv.set('a', 1);
    await kv.set('b', { nested: [1, 2, 3] });
    expect(await kv.get('a')).toBe(1);
    expect(await kv.get('b')).toEqual({ nested: [1, 2, 3] });
    await kv.delete('a');
    expect(await kv.get('a')).toBeUndefined();
    await expect(kv.delete('never-existed')).resolves.toBeUndefined();
  });
  it('overwrites', async () => {
    const kv = await openKv(new IDBFactory());
    await kv.set('k', 'one');
    await kv.set('k', 'two');
    expect(await kv.get('k')).toBe('two');
  });
  it('lists keys by prefix, sorted', async () => {
    const kv = await openKv(new IDBFactory());
    for (const k of ['app:b', 'app:a', 'handle:1', 'app:c']) await kv.set(k, 0);
    expect(await kv.keys('app:')).toEqual(['app:a', 'app:b', 'app:c']);
    expect(await kv.keys()).toHaveLength(4);
    expect(await kv.keys('zzz')).toEqual([]);
  });
  it('stores binary data faithfully', async () => {
    const kv = await openKv(new IDBFactory());
    await kv.set('bin', new Uint8Array([0, 1, 254, 255]));
    expect(await kv.get<Uint8Array>('bin')).toEqual(new Uint8Array([0, 1, 254, 255]));
  });
  it('persists across opens of the same database', async () => {
    const factory = new IDBFactory();
    await (await openKv(factory)).set('x', 'kept');
    expect(await (await openKv(factory)).get('x')).toBe('kept');
  });
  it('keeps separately named databases apart', async () => {
    const factory = new IDBFactory();
    await (await openKv(factory, 'one')).set('x', 1);
    expect(await (await openKv(factory, 'two')).get('x')).toBeUndefined();
  });
});
