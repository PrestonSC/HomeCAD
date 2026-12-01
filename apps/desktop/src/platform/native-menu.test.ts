import { describe, expect, it } from 'vitest';
import type { AppSnapshot } from '../app/app-controller';
import { newProject } from '../app/project-session';
import { DEFAULT_SHORTCUTS } from '../shell/actions';
import { DEFAULT_LAYOUT, togglePanel } from '../shell/layout';
import { buildMenuModel } from '../shell/menu-model';
import { buildKeymap } from '../shell/shortcuts';
import { structureKey } from './native-menu';

const app: AppSnapshot = {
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
};
const model = (over: Partial<AppSnapshot> = {}, bindings = {}, layout = DEFAULT_LAYOUT) =>
  buildMenuModel(
    { app: { ...app, ...over }, layout },
    buildKeymap(DEFAULT_SHORTCUTS, bindings),
    false,
  );

describe('structureKey decides between updating the native menu in place and rebuilding it', () => {
  it('is unchanged when only labels or enabled states change (update in place)', () => {
    const base = structureKey(model());
    expect(structureKey(model({ canUndo: true, undoLabel: 'Rename project' }))).toBe(base);
    expect(structureKey(model({}, {}, togglePanel(DEFAULT_LAYOUT, 'left')))).toBe(base); // "Hide…" becomes "Show…"
  });
  it('changes when a shortcut is remapped, added or removed (rebuild: accelerators are fixed at creation)', () => {
    const base = structureKey(model());
    expect(structureKey(model({}, { 'file.save': 'Mod+Alt+S' }))).not.toBe(base);
    expect(structureKey(model({}, { 'file.save': null }))).not.toBe(base);
    expect(structureKey(model({}, { 'view.resetLayout': 'Mod+Alt+0' }))).not.toBe(base);
  });
  it('changes when menus or items are added or removed', () => {
    const base = structureKey(model());
    const fewer = model().filter((m) => m.name !== 'View');
    expect(structureKey(fewer)).not.toBe(base);
  });
});
