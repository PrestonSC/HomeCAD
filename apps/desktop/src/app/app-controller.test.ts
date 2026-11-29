import { describe, expect, it } from 'vitest';
import { AppController, windowTitle } from './app-controller';
import { encodeProject, newProject } from './project-session';
import { fakePlatform } from './test-platform';
import { PlatformError } from '../platform/types';

const tick = () => new Promise((r) => setTimeout(r, 0));
const bytesOf = (name: string) => {
  const enc = encodeProject(newProject(name));
  if (!enc.ok) throw new Error(enc.message);
  return enc.bytes;
};

function setup(opts: { canSaveInPlace?: boolean } = {}) {
  const p = fakePlatform(opts);
  const app = new AppController(p.platform);
  return { app, ...p };
}

describe('a fresh session', () => {
  it('starts with a clean, untitled project and nothing to undo', () => {
    const { app } = setup();
    const s = app.getSnapshot();
    expect(s.doc.name).toBe('Untitled project');
    expect(s).toMatchObject({
      dirty: false,
      file: null,
      canUndo: false,
      canRedo: false,
      notice: null,
      title: 'Untitled project — HomeCAD',
    });
  });
  it('loads recents on init', async () => {
    const { app, state, ref } = setup();
    state.recents = [{ ref: ref('a.hcad'), openedAt: '2026-11-29T12:00:00Z' }];
    await app.init();
    expect(app.getSnapshot().recents).toHaveLength(1);
  });
  it('survives a recents failure', async () => {
    const { app, platform } = setup();
    platform.getRecents = async () => {
      throw new Error('boom');
    };
    await app.init();
    expect(app.getSnapshot().recents).toEqual([]);
  });
});

describe('editing, dirty state and undo', () => {
  it('renaming marks the project dirty and is undoable with a label', () => {
    const { app } = setup();
    app.rename('Lake house');
    const s = app.getSnapshot();
    expect(s.doc.name).toBe('Lake house');
    expect(s).toMatchObject({
      dirty: true,
      canUndo: true,
      undoLabel: 'Rename project to "Lake house"',
      title: '● Lake house — HomeCAD',
    });
    app.undo();
    expect(app.getSnapshot()).toMatchObject({
      canUndo: false,
      canRedo: true,
      redoLabel: 'Rename project to "Lake house"',
    });
    expect(app.getSnapshot().doc.name).toBe('Untitled project');
    app.redo();
    expect(app.getSnapshot().doc.name).toBe('Lake house');
  });
  it('undoing back to the saved state makes the project clean again (and redo makes it dirty)', async () => {
    const { app, state, ref } = setup();
    expect(app.getSnapshot().dirty).toBe(false);
    app.rename('Lake house');
    expect(app.getSnapshot().dirty).toBe(true);
    app.undo();
    expect(app.getSnapshot()).toMatchObject({ dirty: false, title: 'Untitled project — HomeCAD' });
    app.redo();
    expect(app.getSnapshot().dirty).toBe(true);
    state.nextSaveAs = ref('lake.hcad');
    await app.save();
    expect(app.getSnapshot().dirty).toBe(false);
    app.rename('Lake house 2');
    expect(app.getSnapshot().dirty).toBe(true);
    app.undo();
    expect(app.getSnapshot().dirty).toBe(false); // back at what was saved
    app.undo();
    expect(app.getSnapshot().dirty).toBe(true); // before the saved state
  });
  it('ignores a blank or unchanged name', () => {
    const { app } = setup();
    app.rename('   ');
    app.rename('Untitled project');
    app.rename('  Untitled project  ');
    expect(app.getSnapshot()).toMatchObject({ dirty: false, canUndo: false });
  });
  it('trims the name', () => {
    const { app } = setup();
    app.rename('  Deck  ');
    expect(app.getSnapshot().doc.name).toBe('Deck');
  });
});

describe('observable state', () => {
  it('notifies subscribers on change and not after unsubscribing', () => {
    const { app } = setup();
    let n = 0;
    const off = app.subscribe(() => n++);
    app.rename('A');
    expect(n).toBeGreaterThan(0);
    const seen = n;
    off();
    app.rename('B');
    expect(n).toBe(seen);
  });
  it('returns the same snapshot object while nothing changed (so React does not re-render)', () => {
    const { app } = setup();
    const a = app.getSnapshot();
    app.undo(); // nothing to undo
    app.dismissNotice(); // no notice
    expect(app.getSnapshot()).toBe(a);
  });
  it('keeps the window title in step', async () => {
    const { app, state } = setup();
    await tick();
    app.rename('Lake house');
    await tick();
    expect(state.titles).toEqual(['Untitled project — HomeCAD', '● Lake house — HomeCAD']);
  });
  it('a failing title update never breaks an action', async () => {
    const { app, platform } = setup();
    platform.setWindowTitle = async () => {
      throw new Error('no window');
    };
    app.rename('X');
    await tick();
    expect(app.getSnapshot().doc.name).toBe('X');
  });
  it('windowTitle helper', () => {
    expect(windowTitle('A', true)).toBe('● A — HomeCAD');
    expect(windowTitle('A', false)).toBe('A — HomeCAD');
  });
});

describe('saving', () => {
  it('the first Save asks where (Save As), then saves in place and clears the dirty mark', async () => {
    const { app, calls, state, files, ref } = setup();
    app.rename('Lake house');
    state.nextSaveAs = ref('Lake house.hcad');
    await app.save();
    expect(calls).toContain('saveProjectAs:Lake house.hcad');
    expect(app.getSnapshot()).toMatchObject({
      dirty: false,
      file: { name: 'Lake house.hcad' },
      notice: { kind: 'info', text: 'Saved Lake house.hcad' },
    });
    expect(files.size).toBe(1);
    app.rename('Lake house 2');
    await app.save();
    expect(calls.filter((c) => c.startsWith('saveProject:'))).toHaveLength(1); // second save went in place
    expect(app.getSnapshot().dirty).toBe(false);
  });
  it('what is saved opens back to the same project', async () => {
    const { app, state, files, ref } = setup();
    app.rename('Round trip');
    const saveRef = ref('rt.hcad');
    state.nextSaveAs = saveRef;
    await app.save();
    const other = setup();
    other.state.nextOpen = { ref: saveRef, bytes: files.get(saveRef.id)! };
    await other.app.openFile();
    expect(other.app.getSnapshot().doc.name).toBe('Round trip');
    expect(other.app.getSnapshot().dirty).toBe(false);
  });
  it('Save As always asks, even for a file that already has a name', async () => {
    const { app, calls, state, ref } = setup();
    state.nextSaveAs = ref('one.hcad');
    await app.save();
    state.nextSaveAs = ref('two.hcad');
    await app.saveAs();
    expect(calls.filter((c) => c.startsWith('saveProjectAs:'))).toHaveLength(2);
    expect(app.getSnapshot().file?.name).toBe('two.hcad');
  });
  it('cancelling the dialog changes nothing and says nothing', async () => {
    const { app } = setup();
    app.rename('X');
    await app.saveAs();
    expect(app.getSnapshot()).toMatchObject({ dirty: true, file: null, notice: null });
  });
  it('a failed save keeps the project dirty and shows the reason', async () => {
    const { app, state, ref } = setup();
    app.rename('X');
    state.nextSaveAs = ref('x.hcad');
    state.failSave = new PlatformError('IO', 'Could not save x.hcad: disk full');
    await app.save();
    expect(app.getSnapshot()).toMatchObject({
      dirty: true,
      notice: { kind: 'error', text: 'Could not save x.hcad: disk full' },
    });
  });
  it('says "Downloaded" where the browser can only hand over a copy', async () => {
    const { app, state, ref } = setup({ canSaveInPlace: false });
    state.nextSaveAs = ref('x.hcad');
    await app.save();
    expect(app.getSnapshot().notice?.text).toBe('Downloaded x.hcad');
  });
  it('remembers saved files as recent', async () => {
    const { app, state, ref } = setup();
    app.rename('Lake house');
    state.nextSaveAs = ref('lake.hcad');
    await app.save();
    expect(app.getSnapshot().recents.map((r) => [r.ref.name, r.projectName])).toEqual([
      ['lake.hcad', 'Lake house'],
    ]);
  });
});

describe('opening', () => {
  it('opens a project: replaces the document, clears undo, and is not dirty', async () => {
    const { app, state, ref } = setup();
    app.rename('Old'); // creates undo history…
    state.confirmAnswer = true;
    state.nextOpen = { ref: ref('deck.hcad'), bytes: bytesOf('Deck') };
    await app.openFile();
    expect(app.getSnapshot()).toMatchObject({
      dirty: false,
      canUndo: false,
      file: { name: 'deck.hcad' },
      notice: { kind: 'info', text: 'Opened deck.hcad' },
    });
    expect(app.getSnapshot().doc.name).toBe('Deck');
    expect(app.getSnapshot().recents.map((r) => r.ref.name)).toEqual(['deck.hcad']);
  });
  it('cancelling the dialog leaves everything alone', async () => {
    const { app, state } = setup();
    state.nextOpen = null;
    await app.openFile();
    expect(app.getSnapshot().doc.name).toBe('Untitled project');
  });
  it('a file that is not a project explains why and changes nothing', async () => {
    const { app, state, ref } = setup();
    state.nextOpen = { ref: ref('notes.hcad'), bytes: new TextEncoder().encode('hello') };
    await app.openFile();
    expect(app.getSnapshot()).toMatchObject({ file: null, notice: { kind: 'error' } });
    expect(app.getSnapshot().notice?.text).toMatch(/not a HomeCAD project/);
    expect(app.getSnapshot().recents).toEqual([]);
  });
  it('reopens a recent file, and reports one that has gone missing', async () => {
    const { app, files, ref } = setup();
    const r = ref('deck.hcad');
    files.set(r.id, bytesOf('Deck'));
    await app.openRecent(r);
    expect(app.getSnapshot().doc.name).toBe('Deck');
    await app.openRecent(ref('gone.hcad'));
    expect(app.getSnapshot().notice).toMatchObject({ kind: 'error' });
    expect(app.getSnapshot().doc.name).toBe('Deck'); // still the previous project
  });
  it('clears the selection when the project is replaced', async () => {
    const { app, state, ref } = setup();
    app.selection.select([{ kind: 'assembly', id: 'X' }]);
    state.nextOpen = { ref: ref('d.hcad'), bytes: bytesOf('D') };
    await app.openFile();
    expect(app.selection.selection.items).toEqual([]);
  });
});

describe('unsaved changes are never discarded silently', () => {
  it.each([['newProject'], ['openFile']] as const)(
    '%s asks first and stops if you decline',
    async (action) => {
      const { app, state, calls, ref } = setup();
      app.rename('Precious');
      state.confirmAnswer = false;
      state.nextOpen = { ref: ref('d.hcad'), bytes: bytesOf('Other') };
      await app[action]();
      expect(calls.some((c) => c.startsWith('confirm:') && c.includes('"Precious"'))).toBe(true);
      expect(app.getSnapshot().doc.name).toBe('Precious');
      expect(calls).not.toContain('openProject');
    },
  );
  it('proceeds when you agree', async () => {
    const { app, state } = setup();
    app.rename('Precious');
    state.confirmAnswer = true;
    await app.newProject();
    expect(app.getSnapshot()).toMatchObject({ dirty: false, notice: { text: 'New project' } });
    expect(app.getSnapshot().doc.name).toBe('Untitled project');
  });
  it('does not ask when there is nothing to lose', async () => {
    const { app, calls } = setup();
    await app.newProject();
    expect(calls.filter((c) => c.startsWith('confirm:'))).toEqual([]);
  });
  it('does not ask after a save', async () => {
    const { app, state, calls, ref } = setup();
    app.rename('X');
    state.nextSaveAs = ref('x.hcad');
    await app.save();
    await app.newProject();
    expect(calls.filter((c) => c.startsWith('confirm:'))).toEqual([]);
  });
});

describe('robustness', () => {
  it('ignores a second action while one is in progress (double click)', async () => {
    const { app, platform, state, ref } = setup();
    let release!: () => void;
    platform.openProject = () =>
      new Promise((resolve) => {
        release = () => resolve({ ref: ref('d.hcad'), bytes: bytesOf('D') });
      });
    state.nextOpen = null;
    const first = app.openFile();
    await tick();
    await app.newProject(); // ignored: a dialog is open
    release();
    await first;
    expect(app.getSnapshot().doc.name).toBe('D');
  });
  it('turns unexpected exceptions into a notice instead of crashing', async () => {
    const { app, platform } = setup();
    platform.openProject = async () => {
      throw new Error('kaboom');
    };
    await app.openFile();
    expect(app.getSnapshot().notice).toMatchObject({ kind: 'error', text: 'kaboom' });
    await app.openFile(); // and the guard was released
    expect(app.getSnapshot().notice?.id).toBeGreaterThan(1);
  });
  it('dismisses notices; a repeated message is still a new notice', async () => {
    const { app, state } = setup();
    state.nextOpen = null;
    await app.newProject();
    const first = app.getSnapshot().notice!;
    await app.newProject();
    expect(app.getSnapshot().notice!.id).toBeGreaterThan(first.id);
    app.dismissNotice();
    expect(app.getSnapshot().notice).toBeNull();
  });
  it('stops notifying after dispose', () => {
    const { app } = setup();
    let n = 0;
    app.subscribe(() => n++);
    app.dispose();
    app.rename('X');
    expect(n).toBe(0);
  });
});

describe('new project wizard options', () => {
  it('creates from a template with the chosen name and units', async () => {
    const { app } = setup();
    await app.newProject({ name: 'Cabin', unitSystem: 'metric', template: 'house' });
    const s = app.getSnapshot();
    expect(s.doc.name).toBe('Cabin');
    expect(s.doc.settings.unitSystem).toBe('metric');
    expect(Object.values(s.doc.structures)).toHaveLength(1);
    expect(s.dirty).toBe(false);
    expect(s.canUndo).toBe(false); // the template is the starting point, not an edit
  });
});

describe('autosave and recovery', () => {
  it('writes a recovery copy only while there is unsaved work', async () => {
    const { app, appFiles } = setup();
    await app.autosaveNow();
    expect(appFiles.size).toBe(0);
    app.rename('Precious');
    await app.autosaveNow();
    expect([...appFiles.keys()].sort()).toHaveLength(2);
  });

  it('removes it again after a save', async () => {
    const { app, appFiles, state, ref } = setup();
    app.rename('Precious');
    await app.autosaveNow();
    state.nextSaveAs = ref('p.hcad');
    await app.save();
    await tick();
    expect(appFiles.size).toBe(0);
  });

  it('removes it when you agree to discard the project', async () => {
    const { app, appFiles } = setup();
    app.rename('Precious');
    await app.autosaveNow();
    await app.newProject();
    await tick();
    expect(appFiles.size).toBe(0);
  });

  it('a new session offers the unsaved work, and recovering brings it back as unsaved', async () => {
    const first = setup();
    first.app.rename('Lake house');
    await first.app.autosaveNow();

    // "crash": a new app on the same storage
    const second = new AppController(first.platform);
    await second.init();
    clearIntervalSafe(second);
    const offered = second.getSnapshot().recoverable;
    expect(offered).toHaveLength(1);
    expect(offered[0]).toMatchObject({ projectName: 'Lake house' });

    await second.recover(offered[0]!.projectId);
    const s = second.getSnapshot();
    expect(s.doc.name).toBe('Lake house');
    expect(s.dirty).toBe(true);
    expect(s.recoverable).toEqual([]);
    expect(s.notice?.text).toContain('Recovered');
    expect(first.appFiles.size).toBe(2); // still protected until it is saved
  });

  it('saving a recovered project makes it clean', async () => {
    const f = setup();
    f.app.rename('Lake house');
    await f.app.autosaveNow();
    const app = new AppController(f.platform);
    await app.init();
    clearIntervalSafe(app);
    await app.recover(app.getSnapshot().recoverable[0]!.projectId);
    f.state.nextSaveAs = f.ref('lake.hcad');
    await app.save();
    expect(app.getSnapshot().dirty).toBe(false);
  });

  it('discarding removes the copy', async () => {
    const f = setup();
    f.app.rename('Gone');
    await f.app.autosaveNow();
    const app = new AppController(f.platform);
    await app.init();
    clearIntervalSafe(app);
    await app.discardRecovery(app.getSnapshot().recoverable[0]!.projectId);
    expect(app.getSnapshot().recoverable).toEqual([]);
    expect(f.appFiles.size).toBe(0);
  });

  it('autosaves on a timer after init', async () => {
    const p = fakePlatform();
    const app = new AppController(p.platform, { autosaveMs: 5 });
    await app.init();
    app.rename('Timed');
    await new Promise((r) => setTimeout(r, 40));
    app.dispose();
    expect(p.appFiles.size).toBe(2);
  });
});

function clearIntervalSafe(app: AppController): void {
  app.dispose();
}

describe('closing the window', () => {
  it('closes freely when nothing is unsaved', async () => {
    const { app, calls } = setup();
    expect(await app.confirmClose()).toBe(true);
    expect(calls.filter((c) => c.startsWith('confirm:'))).toEqual([]);
  });
  it('asks when there is unsaved work, and stays open if you decline', async () => {
    const { app, state } = setup();
    app.rename('X');
    state.confirmAnswer = false;
    expect(await app.confirmClose()).toBe(false);
  });
  it('leaves a recovery copy when you quit anyway', async () => {
    const { app, appFiles } = setup();
    app.rename('X');
    expect(await app.confirmClose()).toBe(true);
    expect(appFiles.size).toBe(2);
  });
});

describe('history', () => {
  it('lists steps and jumps to any of them', () => {
    const { app } = setup();
    for (const n of ['A', 'B', 'C']) app.rename(n);
    expect(app.getSnapshot().history.undo).toHaveLength(3);
    app.goToHistory(0); // back to just after the first step
    expect(app.getSnapshot().doc.name).toBe('A');
    expect(app.getSnapshot().history).toMatchObject({
      undo: expect.any(Array),
      redo: expect.any(Array),
    });
    expect(app.getSnapshot().history.redo).toHaveLength(2);
    app.goToHistory(-2); // redo two steps
    expect(app.getSnapshot().doc.name).toBe('C');
  });
});
