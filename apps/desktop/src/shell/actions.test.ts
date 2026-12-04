import { describe, expect, it, vi } from 'vitest';
import type { AppSnapshot } from '../app/app-controller';
import { newProject } from '../app/project-session';
import {
  ACTIONS,
  DEFAULT_SHORTCUTS,
  isEnabled,
  runAction,
  type ActionContext,
  type ActionDeps,
} from './actions';
import { DEFAULT_LAYOUT, togglePanel } from './layout';
import { buildMenuModel, PLATFORM_CLIPBOARD_ACTIONS } from './menu-model';
import { buildKeymap, nativeAccelerator } from './shortcuts';

const snapshot = (over: Partial<AppSnapshot> = {}): AppSnapshot => ({
  doc: newProject(),
  file: null,
  dirty: false,
  canUndo: false,
  canRedo: false,
  undoLabel: undefined,
  history: { undo: [], redo: [] },
  redoLabel: undefined,
  recents: [],
  recoverable: [],
  library: [],
  activeCatalogItemId: null,
  activeGroupId: null,
  notice: null,
  title: 't',
  fasteners: 'off',
  hiddenDetail: new Map(),
  fastenerAssemblies: new Set(),
  siteView: { contourInterval: 500, sun: { on: false, date: '2026-06-21', hour: 12 } },
  phaseFilter: 'complete',
  editExisting: false,
  editOption: null,
  activeLevelId: null,
  ...over,
});
const ctx = (app: Partial<AppSnapshot> = {}, layout = DEFAULT_LAYOUT): ActionContext => ({
  app: snapshot(app),
  layout,
});

describe('the action list', () => {
  it('has unique ids', () => {
    const ids = ACTIONS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('default shortcuts parse and never clash (otherwise users would start with warnings)', () => {
    const k = buildKeymap(DEFAULT_SHORTCUTS);
    expect(k.warnings).toEqual([]);
    for (const a of ACTIONS)
      for (const s of a.shortcuts)
        expect(k.byAction.get(a.id)).toContain(s.replace(/^Mod\+Shift\+/, 'Mod+Shift+'));
  });
  it('every action can be run', () => {
    const deps = fakeDeps();
    for (const a of ACTIONS) expect(runAction(a.id, deps.deps), a.id).toBe(true);
  });
  it('an unknown id does nothing and says so', () => {
    const d = fakeDeps();
    expect(runAction('nope.nothing', d.deps)).toBe(false);
    expect(d.calls).toEqual([]);
  });
});

function fakeDeps() {
  const calls: string[] = [];
  let layout = DEFAULT_LAYOUT;
  const deps: ActionDeps = {
    app: {
      newProject: async () => void calls.push('new'),
      openFile: async () => void calls.push('open'),
      save: async () => void calls.push('save'),
      saveAs: async () => void calls.push('saveAs'),
      exportGlb: async () => (calls.push('glb'), true),
      exportStl: async () => (calls.push('stl'), true),
      undo: () => void calls.push('undo'),
      redo: () => void calls.push('redo'),
      groupSelection: () => void calls.push('group'),
      ungroupSelection: () => void calls.push('ungroup'),
      deleteSelection: () => void calls.push('delete'),
      cycleFasteners: () => void calls.push('fasteners'),
    },
    layout: { update: (fn) => void (layout = fn(layout)) },
    tools: {
      activate: (id) => void calls.push(`tool:${id}`),
      resetPlane: () => void calls.push('plane-reset'),
      copySelection: () => void calls.push('copy'),
      paste: () => void calls.push('paste'),
      duplicate: () => void calls.push('duplicate'),
    },
    viewport: {
      goTo: (v) => void calls.push(`go:${v}`),
      frame: () => void calls.push('frame'),
      toggleProjection: () => void calls.push('proj'),
    },
    showDialog: (n) => void calls.push(`dialog:${n}`),
    focusProjectName: () => void calls.push('rename'),
  };
  return { deps, calls, layout: () => layout };
}

describe('running actions', () => {
  it.each([
    ['file.new', 'dialog:new'],
    ['file.openRecent', 'dialog:recent'],
    ['file.open', 'open'],
    ['file.save', 'save'],
    ['file.saveAs', 'saveAs'],
    ['file.exportGlb', 'glb'],
    ['file.exportStl', 'stl'],
    ['edit.undo', 'undo'],
    ['edit.redo', 'redo'],
    ['edit.renameProject', 'rename'],
    ['edit.group', 'group'],
    ['edit.ungroup', 'ungroup'],
    ['edit.delete', 'delete'],
    ['tool.place', 'tool:place'],
    ['tool.layout', 'tool:layout'],
    ['tool.select', 'tool:null'],
    ['tool.resetPlane', 'plane-reset'],
    ['view.camera.top', 'go:top'],
    ['view.camera.iso', 'go:iso'],
    ['view.camera.frame', 'frame'],
    ['view.camera.projection', 'proj'],
  ])('%s calls %s', (id, call) => {
    const d = fakeDeps();
    runAction(id, d.deps);
    expect(d.calls).toEqual([call]);
  });
  it('view actions change the layout', () => {
    const d = fakeDeps();
    runAction('view.toggleLeft', d.deps);
    expect(d.layout().left.collapsed).toBe(true);
    runAction('view.toggleLeft', d.deps);
    expect(d.layout().left.collapsed).toBe(false);
    runAction('view.toggleBottom', d.deps);
    expect(d.layout().bottom.collapsed).toBe(false);
    runAction('view.toggleRight', d.deps);
    expect(d.layout().right.collapsed).toBe(true);
    runAction('view.showPlan', d.deps);
    expect(d.layout().centerTab).toBe('plan');
    runAction('view.show3d', d.deps);
    expect(d.layout().centerTab).toBe('3d');
    runAction('view.resetLayout', d.deps);
    expect(d.layout()).toBe(DEFAULT_LAYOUT);
  });
  it('does not wait for async file actions (the controller guards re-entry itself)', () => {
    const done = vi.fn();
    const d = fakeDeps();
    d.deps.app.save = () => new Promise(() => done());
    expect(runAction('file.save', d.deps)).toBe(true);
  });
});

describe('enabled state and titles', () => {
  const def = (id: string) => ACTIONS.find((a) => a.id === id)!;
  it('undo and redo follow the history, and name what they will do', () => {
    expect(isEnabled(def('edit.undo'), ctx())).toBe(false);
    expect(def('edit.undo').title(ctx())).toBe('Undo');
    const c = ctx({
      canUndo: true,
      undoLabel: 'Move Stud',
      canRedo: true,
      redoLabel: 'Delete Wall',
    });
    expect(isEnabled(def('edit.undo'), c)).toBe(true);
    expect(def('edit.undo').title(c)).toBe('Undo Move Stud');
    expect(def('edit.redo').title(c)).toBe('Redo Delete Wall');
  });
  it('panel toggles say show or hide', () => {
    expect(def('view.toggleLeft').title(ctx())).toBe('Hide Left Sidebar');
    expect(def('view.toggleLeft').title(ctx({}, togglePanel(DEFAULT_LAYOUT, 'left')))).toBe(
      'Show Left Sidebar',
    );
    expect(def('view.toggleBottom').title(ctx())).toBe('Show Bottom Drawer'); // starts collapsed
  });
  it('everything else is always enabled', () => {
    for (const id of ['file.new', 'file.open', 'file.save', 'view.resetLayout'])
      expect(isEnabled(def(id), ctx())).toBe(true);
  });
});

describe('menu model', () => {
  const keymap = buildKeymap(DEFAULT_SHORTCUTS);
  it('has File, Edit and View, with groups split by separators', () => {
    const m = buildMenuModel(ctx(), keymap, false);
    // the tools are on the toolbar, so there is no Tools menu to repeat them
    expect(m.map((x) => x.name)).toEqual(['File', 'Edit', 'View', 'Help']);
    const file = m[0]!.entries;
    expect(file.map((e) => (e.type === 'separator' ? '—' : e.label))).toEqual([
      'New Project…',
      'Open…',
      'Open Recent…',
      'Recover Unsaved Work…',
      'Open Example Project…',
      '—',
      'Save',
      'Save As…',
      '—',
      'Export 3D model (GLB)…',
      'Export selection (STL)…',
    ]);
  });
  it('every action that belongs in a menu appears exactly once; the rest (tools, views, grouping) have their key but not a menu entry', () => {
    const all = buildMenuModel(ctx(), keymap, false)
      .flatMap((m) => m.entries)
      .flatMap((e) => (e.type === 'action' ? [e.id] : []));
    expect(all.sort()).toEqual(
      ACTIONS.filter((a) => a.inMenu !== false)
        .map((a) => a.id)
        .sort(),
    );
    const left = ACTIONS.filter((a) => a.inMenu === false).map((a) => a.id);
    expect(left).toEqual(
      expect.arrayContaining(['tool.move', 'tool.place', 'view.show3d', 'edit.group']),
    );
    // they still work from the keyboard
    expect(ACTIONS.find((a) => a.id === 'tool.move')!.shortcuts).toEqual(['M']);
  });
  it('never starts or ends a menu with a separator, and never doubles one', () => {
    for (const menu of buildMenuModel(ctx(), keymap, false)) {
      const types = menu.entries.map((e) => e.type);
      expect(types[0]).toBe('action');
      expect(types[types.length - 1]).toBe('action');
      expect(types.join(',')).not.toContain('separator,separator');
    }
  });
  it('shows shortcuts the way the platform writes them', () => {
    const find = (m: ReturnType<typeof buildMenuModel>, id: string) =>
      m.flatMap((x) => x.entries).find((e) => e.type === 'action' && e.id === id) as Extract<
        ReturnType<typeof buildMenuModel>[number]['entries'][number],
        { type: 'action' }
      >;
    const mac = buildMenuModel(ctx(), keymap, true);
    const win = buildMenuModel(ctx(), keymap, false);
    expect(find(mac, 'file.saveAs')).toMatchObject({
      shortcut: '⇧⌘S',
      accelerator: 'CmdOrCtrl+Shift+S',
    });
    expect(find(win, 'file.saveAs')).toMatchObject({
      shortcut: 'Ctrl+Shift+S',
      accelerator: 'CmdOrCtrl+Shift+S',
    });
    expect(find(win, 'view.resetLayout').shortcut).toBeUndefined();
  });
  it('shows a remapped shortcut, and nothing for an unbound one', () => {
    const k = buildKeymap(DEFAULT_SHORTCUTS, { 'file.save': 'Mod+Alt+S', 'file.open': null });
    const entries = buildMenuModel(ctx(), k, false).flatMap((m) => m.entries);
    expect(entries.find((e) => e.type === 'action' && e.id === 'file.save')).toMatchObject({
      shortcut: 'Ctrl+Alt+S',
    });
    expect(entries.find((e) => e.type === 'action' && e.id === 'file.open')).toMatchObject({
      shortcut: undefined,
    });
  });
  it('carries enabled state and dynamic labels from the context', () => {
    const entries = buildMenuModel(
      ctx({ canUndo: true, undoLabel: 'Rename project' }),
      keymap,
      false,
    ).flatMap((m) => m.entries);
    expect(entries.find((e) => e.type === 'action' && e.id === 'edit.undo')).toMatchObject({
      label: 'Undo Rename project',
      enabled: true,
    });
    expect(entries.find((e) => e.type === 'action' && e.id === 'edit.redo')).toMatchObject({
      label: 'Redo',
      enabled: false,
    });
  });
  it('a native accelerator is there exactly for the keys a native menu may own (what the desktop self-test checks)', () => {
    for (const e of buildMenuModel(ctx(), keymap, false).flatMap((m) => m.entries)) {
      if (e.type !== 'action') continue;
      expect(e.accelerator !== undefined, e.id).toBe(
        !PLATFORM_CLIPBOARD_ACTIONS.has(e.id) &&
          nativeAccelerator(DEFAULT_SHORTCUTS[e.id]![0] ?? '') !== null,
      );
    }
  });
  it('omits a menu with no items', () => {
    expect(
      buildMenuModel(
        ctx(),
        keymap,
        false,
        ACTIONS.filter((a) => a.menu === 'File'),
      ).map((m) => m.name),
    ).toEqual(['File']);
  });
});
