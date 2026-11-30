import { describe, expect, it } from 'vitest';
import { createTauriAdapter, mapTauriError, type TauriDeps } from './tauri';
import { PlatformError } from './types';

/** An in-memory file system that models what the Rust command does, so the adapter's behaviour is observable. */
function fakeDeps(
  opts: {
    openPath?: string | null;
    savePath?: string | null;
    failWrite?: (path: string) => string | undefined;
    launch?: string[];
  } = {},
) {
  const files = new Map<string, Uint8Array>();
  const dirs = new Set<string>(['/data']);
  const log: string[] = [];
  const closeHandlers = new Set<() => Promise<boolean>>();
  const openHandlers = new Set<(path: string) => void>();
  const deps: TauriDeps = {
    pickOpen: async () => (opts.openPath === undefined ? '/home/me/deck.hcad' : opts.openPath),
    pickSave: async (name) => {
      log.push(`pickSave:${name}`);
      return opts.savePath === undefined ? `/home/me/${name}` : opts.savePath;
    },
    readFile: async (p) => {
      const f = files.get(p);
      if (!f) throw new Error(`No such file or directory (os error 2): ${p}`);
      return f;
    },
    saveAtomic: async (p, bytes, { backup }) => {
      const failure = opts.failWrite?.(p);
      if (failure) throw new Error(failure);
      if (backup && files.has(p)) files.set(`${p}.bak`, files.get(p)!);
      files.set(p, bytes);
      log.push(`save:${p}:${backup ? 'bak' : 'nobak'}`);
    },
    openUrl: async (u) => void log.push(`open:${u}`),
    launchPaths: async () => opts.launch ?? [],
    onOpenPath: async (handler) => {
      openHandlers.add(handler);
      return () => void openHandlers.delete(handler);
    },
    appDataDir: async () => '/data',
    join: async (...parts) => parts.join('/'),
    basename: (p) => p.split('/').pop()!,
    mkdirp: async (p) => void dirs.add(p),
    readDir: async (p) => {
      if (!dirs.has(p)) throw new Error('No such file or directory');
      return [...files.keys()]
        .filter((k) => k.startsWith(`${p}/`))
        .map((k) => k.slice(p.length + 1));
    },
    remove: async (p) => {
      if (!files.delete(p)) throw new Error('No such file or directory (os error 2)');
    },
    confirm: async (m) => m.includes('yes'),
    setWindowTitle: async (t) => void log.push(`title:${t}`),
    onCloseRequested: async (handler) => {
      closeHandlers.add(handler);
      return () => void closeHandlers.delete(handler);
    },
  };
  return { deps, files, log, dirs, closeHandlers, openHandlers };
}
const bytes = (...n: number[]) => new Uint8Array(n);

describe('mapTauriError', () => {
  it.each([
    ['No such file or directory (os error 2)', 'NOT_FOUND'],
    ['The system cannot find the file specified.', 'NOT_FOUND'],
    ['ENOENT: no such file', 'NOT_FOUND'],
    ['forbidden path: /etc/passwd', 'PERMISSION_DENIED'],
    ['Permission denied (os error 13)', 'PERMISSION_DENIED'],
    ['Access is denied.', 'PERMISSION_DENIED'],
    ['path not allowed on the configured scope', 'PERMISSION_DENIED'],
    ['disk full', 'IO'],
  ])('%s -> %s', (message, code) => {
    expect(mapTauriError(new Error(message), 'x').code).toBe(code);
    expect(mapTauriError(message, 'x').code).toBe(code); // the plugins reject with bare strings
  });
  it('passes PlatformErrors through and names what failed', () => {
    const original = new PlatformError('IO', 'already mapped');
    expect(mapTauriError(original, 'x')).toBe(original);
    expect(mapTauriError('boom', 'Could not save deck.hcad').message).toBe(
      'Could not save deck.hcad: boom',
    );
  });
});

describe('open', () => {
  it('reads the chosen file and builds a path-based ref', async () => {
    const { deps, files } = fakeDeps();
    files.set('/home/me/deck.hcad', bytes(1, 2, 3));
    const a = createTauriAdapter(deps);
    const opened = await a.openProject();
    expect(opened).toEqual({
      ref: { id: '/home/me/deck.hcad', name: 'deck.hcad', path: '/home/me/deck.hcad' },
      bytes: bytes(1, 2, 3),
    });
  });
  it('returns null when the dialog is cancelled', async () => {
    expect(await createTauriAdapter(fakeDeps({ openPath: null }).deps).openProject()).toBeNull();
  });
  it('reports a missing file as NOT_FOUND with the file name', async () => {
    const a = createTauriAdapter(fakeDeps().deps);
    await expect(a.openProject()).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: expect.stringContaining('deck.hcad'),
    });
  });
  it('reopens a recent file by path, and refuses refs without one', async () => {
    const { deps, files } = fakeDeps();
    files.set('/x/y.hcad', bytes(9));
    const a = createTauriAdapter(deps);
    expect(
      (await a.openRecent({ id: '/x/y.hcad', name: 'y.hcad', path: '/x/y.hcad' })).bytes,
    ).toEqual(bytes(9));
    await expect(a.openRecent({ id: 'abc', name: 'y.hcad' })).rejects.toMatchObject({
      code: 'UNSUPPORTED',
    });
    await expect(
      a.openRecent({ id: '/gone.hcad', name: 'gone.hcad', path: '/gone.hcad' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('save', () => {
  it('saves in place with a .bak of the previous version', async () => {
    const { deps, files, log } = fakeDeps();
    const a = createTauriAdapter(deps);
    const ref = { id: '/p/deck.hcad', name: 'deck.hcad', path: '/p/deck.hcad' };
    await a.saveProject(bytes(1), ref);
    expect(files.has('/p/deck.hcad.bak')).toBe(false); // nothing to back up the first time
    await a.saveProject(bytes(2), ref);
    expect(files.get('/p/deck.hcad')).toEqual(bytes(2));
    expect(files.get('/p/deck.hcad.bak')).toEqual(bytes(1));
    expect(log.filter((l) => l.startsWith('save:'))).toEqual([
      'save:/p/deck.hcad:bak',
      'save:/p/deck.hcad:bak',
    ]);
  });
  it('returns the same ref, and refuses a ref with no path', async () => {
    const a = createTauriAdapter(fakeDeps().deps);
    const ref = { id: '/p/d.hcad', name: 'd.hcad', path: '/p/d.hcad' };
    expect(await a.saveProject(bytes(1), ref)).toBe(ref);
    await expect(a.saveProject(bytes(1), { id: 'x', name: 'x.hcad' })).rejects.toMatchObject({
      code: 'UNSUPPORTED',
    });
  });
  it('save-as asks for a name, adds .hcad if the user left it off, and returns the new ref', async () => {
    const { deps, files, log } = fakeDeps({ savePath: '/home/me/Lake house' });
    const ref = await createTauriAdapter(deps).saveProjectAs(bytes(7), 'Lake house.hcad');
    expect(log[0]).toBe('pickSave:Lake house.hcad');
    expect(ref).toEqual({
      id: '/home/me/Lake house.hcad',
      name: 'Lake house.hcad',
      path: '/home/me/Lake house.hcad',
    });
    expect(files.get('/home/me/Lake house.hcad')).toEqual(bytes(7));
  });
  it('save-as keeps an extension that is already there (any case)', async () => {
    const { deps } = fakeDeps({ savePath: '/p/DECK.HCAD' });
    expect((await createTauriAdapter(deps).saveProjectAs(bytes(1), 'x'))?.path).toBe(
      '/p/DECK.HCAD',
    );
  });
  it('save-as returns null when cancelled and writes nothing', async () => {
    const { deps, files } = fakeDeps({ savePath: null });
    expect(await createTauriAdapter(deps).saveProjectAs(bytes(1), 'x.hcad')).toBeNull();
    expect(files.size).toBe(0);
  });
  it('maps write failures, leaving the previous file intact', async () => {
    const { deps, files } = fakeDeps({ failWrite: () => 'No space left on device' });
    files.set('/p/d.hcad', bytes(1));
    const a = createTauriAdapter(deps);
    await expect(
      a.saveProject(bytes(2), { id: '/p/d.hcad', name: 'd.hcad', path: '/p/d.hcad' }),
    ).rejects.toMatchObject({ code: 'IO', message: expect.stringContaining('No space left') });
    expect(files.get('/p/d.hcad')).toEqual(bytes(1));
  });
  it('maps scope violations to PERMISSION_DENIED', async () => {
    const { deps } = fakeDeps({ failWrite: () => 'forbidden path: /etc/x.hcad' });
    await expect(
      createTauriAdapter(deps).saveProject(bytes(1), {
        id: '/etc/x.hcad',
        name: 'x.hcad',
        path: '/etc/x.hcad',
      }),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  });
  it('exports without leaving a backup', async () => {
    const { deps, files, log } = fakeDeps({ savePath: '/p/list.csv' });
    const a = createTauriAdapter(deps);
    expect(await a.exportFile(bytes(1), 'list.csv', 'text/csv')).toBe(true);
    expect(await a.exportFile(bytes(2), 'list.csv', 'text/csv')).toBe(true);
    expect(files.has('/p/list.csv.bak')).toBe(false);
    expect(log.filter((l) => l.startsWith('save:'))).toEqual([
      'save:/p/list.csv:nobak',
      'save:/p/list.csv:nobak',
    ]);
    expect(
      await createTauriAdapter(fakeDeps({ savePath: null }).deps).exportFile(
        bytes(1),
        'x',
        'text/csv',
      ),
    ).toBe(false);
  });
});

describe('app files', () => {
  it('round-trips, lists by prefix, and removes', async () => {
    const a = createTauriAdapter(fakeDeps().deps);
    expect(await a.readAppFile('settings.json')).toBeNull();
    await a.writeAppFile('settings.json', bytes(1));
    await a.writeAppFile('recovery-A.hcad', bytes(2));
    await a.writeAppFile('recovery-B.hcad', bytes(3));
    expect(await a.readAppFile('settings.json')).toEqual(bytes(1));
    expect(await a.listAppFiles('recovery-')).toEqual(['recovery-A.hcad', 'recovery-B.hcad']);
    expect(await a.listAppFiles()).toHaveLength(3);
    await a.removeAppFile('recovery-A.hcad');
    expect(await a.listAppFiles('recovery-')).toEqual(['recovery-B.hcad']);
    await expect(a.removeAppFile('recovery-A.hcad')).resolves.toBeUndefined(); // already gone is fine
  });
  it('hides temp and backup files from listings', async () => {
    const { deps, files } = fakeDeps();
    const a = createTauriAdapter(deps);
    await a.writeAppFile('a.json', bytes(1));
    files.set('/data/a.json.tmp', bytes(0));
    files.set('/data/a.json.bak', bytes(0));
    expect(await a.listAppFiles()).toEqual(['a.json']);
  });
  it('lists nothing before the folder exists', async () => {
    const { deps, dirs } = fakeDeps();
    dirs.clear();
    expect(await createTauriAdapter(deps).listAppFiles()).toEqual([]);
  });
  it('rejects unsafe names before touching the disk', async () => {
    const { deps, files } = fakeDeps();
    const a = createTauriAdapter(deps);
    for (const bad of ['../x', 'a/b', '', '.x']) {
      await expect(a.readAppFile(bad)).rejects.toMatchObject({ code: 'INVALID_NAME' });
      await expect(a.writeAppFile(bad, bytes(1))).rejects.toMatchObject({ code: 'INVALID_NAME' });
      await expect(a.removeAppFile(bad)).rejects.toMatchObject({ code: 'INVALID_NAME' });
    }
    expect(files.size).toBe(0);
  });
});

describe('recents', () => {
  const entry = (n: string) => ({
    ref: { id: `/p/${n}.hcad`, name: `${n}.hcad`, path: `/p/${n}.hcad` },
    openedAt: '2026-11-29T12:00:00Z',
  });
  it('persists newest-first across adapter instances (i.e. across app restarts)', async () => {
    const { deps } = fakeDeps();
    const first = createTauriAdapter(deps);
    await first.addRecent(entry('a'));
    await first.addRecent(entry('b'));
    await first.addRecent(entry('a'));
    const second = createTauriAdapter(deps);
    expect((await second.getRecents()).map((r) => r.ref.name)).toEqual(['a.hcad', 'b.hcad']);
    await second.removeRecent('/p/a.hcad');
    expect((await second.getRecents()).map((r) => r.ref.name)).toEqual(['b.hcad']);
    await second.clearRecents();
    expect(await second.getRecents()).toEqual([]);
  });
  it('treats a corrupted recents file as empty', async () => {
    const { deps } = fakeDeps();
    const a = createTauriAdapter(deps);
    await a.writeAppFile('recent.json', new TextEncoder().encode('{garbage'));
    expect(await a.getRecents()).toEqual([]);
    await a.addRecent(entry('a'));
    expect(await a.getRecents()).toHaveLength(1);
  });
});

describe('misc', () => {
  it('identifies as Tauri and can save in place', () => {
    const a = createTauriAdapter(fakeDeps().deps);
    expect(a.kind).toBe('tauri');
    expect(a.canSaveInPlace).toBe(true);
  });
  it('sets the native window title', async () => {
    const { deps, log } = fakeDeps();
    await createTauriAdapter(deps).setWindowTitle('Lake house — HomeCAD');
    expect(log).toContain('title:Lake house — HomeCAD');
  });
  it('delegates confirm to the native dialog', async () => {
    const a = createTauriAdapter(fakeDeps().deps);
    expect(await a.confirm('yes please')).toBe(true);
    expect(await a.confirm('nope')).toBe(false);
  });
});

describe('close guard', () => {
  it('registers a handler that can veto, and unregisters', async () => {
    const t = fakeDeps();
    const adapter = createTauriAdapter(t.deps);
    const off = adapter.onCloseRequested!(async () => false);
    await Promise.resolve();
    await Promise.resolve();
    expect(t.closeHandlers.size).toBe(1);
    expect(await [...t.closeHandlers][0]!()).toBe(false);
    off();
    expect(t.closeHandlers.size).toBe(0);
  });
  it('unregistering before registration finished still unregisters', async () => {
    const t = fakeDeps();
    const adapter = createTauriAdapter(t.deps);
    adapter.onCloseRequested!(async () => true)();
    await new Promise((r) => setTimeout(r, 0));
    expect(t.closeHandlers.size).toBe(0);
  });
});

describe('opening a file from the OS', () => {
  it('launchFile reads the first launch path that can be read', async () => {
    const f = fakeDeps({ launch: ['/home/me/gone.hcad', '/home/me/house.hcad'] });
    f.files.set('/home/me/house.hcad', bytes(1, 2));
    const opened = await createTauriAdapter(f.deps).launchFile!();
    expect(opened?.ref).toMatchObject({ name: 'house.hcad', path: '/home/me/house.hcad' });
    expect([...opened!.bytes]).toEqual([1, 2]);
  });
  it('launchFile is null when the app was started plainly', async () => {
    expect(await createTauriAdapter(fakeDeps().deps).launchFile!()).toBeNull();
  });
  it('onOpenFile reads a file the OS hands over later, and stops listening when asked', async () => {
    const f = fakeDeps();
    f.files.set('/home/me/a.hcad', bytes(9));
    const got: string[] = [];
    const stop = createTauriAdapter(f.deps).onOpenFile!((o) => got.push(o.ref.name));
    await new Promise((r) => setTimeout(r, 0));
    [...f.openHandlers].forEach((h) => h('/home/me/a.hcad'));
    await new Promise((r) => setTimeout(r, 0));
    expect(got).toEqual(['a.hcad']);
    stop();
    expect(f.openHandlers.size).toBe(0);
  });
});
