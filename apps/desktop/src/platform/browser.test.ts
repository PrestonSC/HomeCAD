import { describe, expect, it } from 'vitest';
import { createBrowserAdapter, type BrowserEnv, type FsaHandle } from './browser';
import type { KvStore } from './idb';

const bytes = (...n: number[]) => new Uint8Array(n);
const abort = () => Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' });

class MapKv implements KvStore {
  readonly map = new Map<string, unknown>();
  async get<T>(k: string) {
    return this.map.get(k) as T | undefined;
  }
  async set(k: string, v: unknown) {
    this.map.set(k, v);
  }
  async delete(k: string) {
    this.map.delete(k);
  }
  async keys(prefix = '') {
    return [...this.map.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
}

/** A file whose writable only commits on close(), like the real API. */
function fakeHandle(
  name: string,
  initial: Uint8Array,
  opts: {
    permission?: 'granted' | 'denied' | 'prompt';
    promptResult?: 'granted' | 'denied';
    failWrite?: boolean;
    failGetFile?: Error;
  } = {},
) {
  const state = {
    content: initial,
    aborted: 0,
    closed: 0,
    permission: opts.permission ?? 'granted',
    requested: 0,
  };
  const handle: FsaHandle = {
    name,
    async getFile() {
      if (opts.failGetFile) throw opts.failGetFile;
      return new File([new Uint8Array(state.content)], name);
    },
    async createWritable() {
      let pending: Uint8Array | null = null;
      return {
        async write(d) {
          if (opts.failWrite) throw new Error('disk full');
          pending = d;
        },
        async close() {
          state.closed++;
          if (pending) state.content = pending;
        },
        async abort() {
          state.aborted++;
          pending = null;
        },
      };
    },
    async queryPermission() {
      return state.permission;
    },
    async requestPermission() {
      state.requested++;
      state.permission = opts.promptResult ?? 'denied';
      return state.permission;
    },
  };
  return { handle, state };
}

function setup(over: Partial<BrowserEnv> & { fsa?: boolean } = {}) {
  let n = 0;
  const downloads: Array<{ name: string; mime: string; bytes: Uint8Array }> = [];
  const titles: string[] = [];
  const kv = new MapKv();
  const env: BrowserEnv = {
    ...(over.fsa === false
      ? {}
      : {
          showOpenFilePicker: async () => {
            throw new Error('configure me');
          },
          showSaveFilePicker: async () => {
            throw new Error('configure me');
          },
        }),
    pickFileViaInput: async () => null,
    download: (b, name, mime) => void downloads.push({ name, mime, bytes: b }),
    kv,
    confirm: (m) => m.includes('yes'),
    setTitle: (t) => void titles.push(t),
    randomId: () => `id${++n}`,
    ...over,
  };
  delete (env as { fsa?: boolean }).fsa;
  return { env, kv, downloads, titles, adapter: createBrowserAdapter(env) };
}

describe('with the File System Access API', () => {
  it('opens a file and remembers its handle for later saves', async () => {
    const { handle } = fakeHandle('deck.hcad', bytes(1, 2, 3));
    const { adapter, kv } = setup({ showOpenFilePicker: async () => [handle] });
    expect(adapter.canSaveInPlace).toBe(true);
    const opened = await adapter.openProject();
    expect(opened).toEqual({ ref: { id: 'id1', name: 'deck.hcad' }, bytes: bytes(1, 2, 3) });
    expect(kv.map.get('handle:id1')).toBe(handle);
  });
  it('treats cancelling the picker as null, not an error', async () => {
    const { adapter } = setup({
      showOpenFilePicker: async () => {
        throw abort();
      },
      showSaveFilePicker: async () => {
        throw abort();
      },
    });
    expect(await adapter.openProject()).toBeNull();
    expect(await adapter.saveProjectAs(bytes(1), 'x.hcad')).toBeNull();
    expect(await adapter.exportFile(bytes(1), 'x.csv', 'text/csv')).toBe(false);
  });
  it('treats an empty selection as cancelled', async () => {
    expect(await setup({ showOpenFilePicker: async () => [] }).adapter.openProject()).toBeNull();
  });
  it('saves in place through the stored handle', async () => {
    const { handle, state } = fakeHandle('deck.hcad', bytes(1));
    const { adapter, downloads } = setup({ showOpenFilePicker: async () => [handle] });
    const { ref } = (await adapter.openProject())!;
    await adapter.saveProject(bytes(9, 9), ref);
    expect(state.content).toEqual(bytes(9, 9));
    expect(downloads).toEqual([]);
  });
  it('a failed write aborts the stream and leaves the original file untouched', async () => {
    const { handle, state } = fakeHandle('deck.hcad', bytes(1), { failWrite: true });
    const { adapter } = setup({ showOpenFilePicker: async () => [handle] });
    const { ref } = (await adapter.openProject())!;
    await expect(adapter.saveProject(bytes(2), ref)).rejects.toMatchObject({
      code: 'IO',
      message: expect.stringContaining('disk full'),
    });
    expect(state.content).toEqual(bytes(1));
    expect(state.aborted).toBe(1);
  });
  it('asks for permission again when it has lapsed, and fails clearly if refused', async () => {
    const granted = fakeHandle('a.hcad', bytes(1), {
      permission: 'prompt',
      promptResult: 'granted',
    });
    const a = setup({ showOpenFilePicker: async () => [granted.handle] });
    const { ref } = (await a.adapter.openProject())!;
    granted.state.permission = 'prompt';
    await a.adapter.saveProject(bytes(5), ref);
    expect(granted.state.requested).toBe(1);
    expect(granted.state.content).toEqual(bytes(5));

    const denied = fakeHandle('b.hcad', bytes(1), { permission: 'prompt', promptResult: 'denied' });
    const b = setup({ showOpenFilePicker: async () => [denied.handle] });
    const opened = (await b.adapter.openProject())!;
    await expect(b.adapter.saveProject(bytes(5), opened.ref)).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
    expect(denied.state.content).toEqual(bytes(1));
  });
  it('save-as writes, remembers the new handle, and adds the extension', async () => {
    const { handle, state } = fakeHandle('Lake house.hcad', bytes());
    let suggested = '';
    const { adapter, kv } = setup({
      showSaveFilePicker: async (o) => {
        suggested = o.suggestedName ?? '';
        return handle;
      },
    });
    const ref = await adapter.saveProjectAs(bytes(4, 5), 'Lake house');
    expect(suggested).toBe('Lake house.hcad');
    expect(ref).toEqual({ id: 'id1', name: 'Lake house.hcad' });
    expect(state.content).toEqual(bytes(4, 5));
    expect(kv.map.has('handle:id1')).toBe(true);
  });
  it('reopens from the recent list through the stored handle', async () => {
    const { handle } = fakeHandle('deck.hcad', bytes(7));
    const { adapter } = setup({ showOpenFilePicker: async () => [handle] });
    const { ref } = (await adapter.openProject())!;
    expect((await adapter.openRecent(ref)).bytes).toEqual(bytes(7));
  });
  it('explains when a recent file cannot be reopened (handle lost)', async () => {
    await expect(
      setup().adapter.openRecent({ id: 'ghost', name: 'ghost.hcad' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', message: expect.stringContaining('use Open') });
  });
  it('maps a vanished file to NOT_FOUND', async () => {
    const { handle } = fakeHandle('gone.hcad', bytes(1), {
      failGetFile: Object.assign(new Error('x'), { name: 'NotFoundError' }),
    });
    await expect(
      setup({ showOpenFilePicker: async () => [handle] }).adapter.openProject(),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('exports through a save dialog', async () => {
    const { handle, state } = fakeHandle('list.csv', bytes());
    const { adapter } = setup({ showSaveFilePicker: async () => handle });
    expect(await adapter.exportFile(bytes(1, 2), 'list.csv', 'text/csv')).toBe(true);
    expect(state.content).toEqual(bytes(1, 2));
  });
  it('maps other picker failures', async () => {
    const { adapter } = setup({
      showOpenFilePicker: async () => {
        throw Object.assign(new Error('blocked'), { name: 'SecurityError' });
      },
    });
    await expect(adapter.openProject()).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  });
});

describe('fallback (no File System Access API)', () => {
  it('opens through a file input', async () => {
    const { adapter } = setup({
      fsa: false,
      pickFileViaInput: async (accept) =>
        accept === '.hcad' ? new File([bytes(3, 2, 1)], 'deck.hcad') : null,
    });
    expect(adapter.canSaveInPlace).toBe(false);
    expect(await adapter.openProject()).toEqual({
      ref: { id: 'id1', name: 'deck.hcad' },
      bytes: bytes(3, 2, 1),
    });
  });
  it('returns null if the input is cancelled', async () => {
    expect(await setup({ fsa: false }).adapter.openProject()).toBeNull();
  });
  it('save and save-as download a copy', async () => {
    const { adapter, downloads } = setup({ fsa: false });
    const ref = await adapter.saveProjectAs(bytes(1), 'Lake house');
    expect(ref).toEqual({ id: 'id1', name: 'Lake house.hcad' });
    await adapter.saveProject(bytes(2), ref!);
    expect(downloads.map((d) => [d.name, d.mime, [...d.bytes]])).toEqual([
      ['Lake house.hcad', 'application/zip', [1]],
      ['Lake house.hcad', 'application/zip', [2]],
    ]);
  });
  it('exports as a download', async () => {
    const { adapter, downloads } = setup({ fsa: false });
    expect(await adapter.exportFile(bytes(1), 'list.csv', 'text/csv')).toBe(true);
    expect(downloads[0]).toMatchObject({ name: 'list.csv', mime: 'text/csv' });
  });
  it('cannot reopen recent files and says so', async () => {
    await expect(
      setup({ fsa: false }).adapter.openRecent({ id: 'x', name: 'x.hcad' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('app files and recents', () => {
  it('round-trip, list by prefix, and remove', async () => {
    const { adapter } = setup();
    expect(await adapter.readAppFile('settings.json')).toBeNull();
    await adapter.writeAppFile('settings.json', bytes(1));
    await adapter.writeAppFile('recovery-A.hcad', bytes(2));
    await adapter.writeAppFile('recovery-B.hcad', bytes(3));
    expect(await adapter.readAppFile('settings.json')).toEqual(bytes(1));
    expect(await adapter.listAppFiles('recovery-')).toEqual(['recovery-A.hcad', 'recovery-B.hcad']);
    await adapter.removeAppFile('recovery-A.hcad');
    expect(await adapter.listAppFiles('recovery-')).toEqual(['recovery-B.hcad']);
  });
  it('keeps app files separate from file handles', async () => {
    const { adapter, kv } = setup();
    await adapter.writeAppFile('a.json', bytes(1));
    kv.map.set('handle:z', 'x');
    expect(await adapter.listAppFiles()).toEqual(['a.json']);
  });
  it('rejects unsafe names', async () => {
    const { adapter } = setup();
    for (const bad of ['../x', 'a/b', '']) {
      await expect(adapter.readAppFile(bad)).rejects.toMatchObject({ code: 'INVALID_NAME' });
      await expect(adapter.writeAppFile(bad, bytes())).rejects.toMatchObject({
        code: 'INVALID_NAME',
      });
    }
  });
  it('recents persist, dedupe, and drop their handles when removed or cleared', async () => {
    const { adapter, kv } = setup();
    const entry = (id: string) => ({
      ref: { id, name: `${id}.hcad` },
      openedAt: '2026-11-29T12:00:00Z',
    });
    kv.map.set('handle:a', 'HA');
    kv.map.set('handle:b', 'HB');
    await adapter.addRecent(entry('a'));
    await adapter.addRecent(entry('b'));
    await adapter.addRecent(entry('a'));
    expect((await adapter.getRecents()).map((r) => r.ref.id)).toEqual(['a', 'b']);
    await adapter.removeRecent('a');
    expect((await adapter.getRecents()).map((r) => r.ref.id)).toEqual(['b']);
    expect(kv.map.has('handle:a')).toBe(false);
    await adapter.clearRecents();
    expect(await adapter.getRecents()).toEqual([]);
    expect(kv.map.has('handle:b')).toBe(false);
  });
  it('only remembers files it can reopen: the download/upload fallback has no handle, so nothing is listed', async () => {
    const { adapter } = setup({
      fsa: false,
      pickFileViaInput: async () => new File([bytes(1)], 'deck.hcad'),
    });
    const opened = (await adapter.openProject())!;
    await adapter.addRecent({ ref: opened.ref, openedAt: '2026-11-29T12:00:00Z' });
    expect(await adapter.getRecents()).toEqual([]);
  });
  it('survives corrupt recents', async () => {
    const { adapter, kv } = setup();
    kv.map.set('app:recent.json', new TextEncoder().encode('not json'));
    expect(await adapter.getRecents()).toEqual([]);
  });
  it('sets the window title', async () => {
    const { adapter, titles } = setup();
    await adapter.setWindowTitle('● Lake house — HomeCAD');
    expect(titles).toEqual(['● Lake house — HomeCAD']);
  });
  it('confirms through the page', async () => {
    const { adapter } = setup();
    expect(await adapter.confirm('yes')).toBe(true);
    expect(await adapter.confirm('no')).toBe(false);
    expect(adapter.kind).toBe('browser');
  });
});
