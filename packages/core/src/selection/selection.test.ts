import { describe, expect, it } from 'vitest';
import { makeAssembly, makePart, setup, unwrapOk } from '../commands/test-helpers';
import {
  applySelection,
  drillIn,
  drillOut,
  EMPTY_SELECTION,
  generatedPartId,
  isSelected,
  itemExists,
  parseGeneratedPartId,
  pruneSelection,
  selectedGeneratedParts,
  selectedIds,
  selectionKey,
  selectionOf,
  single,
  type SelectionItem,
} from './selection';
import { SelectionStore } from './selection-store';

const asm = (id: string): SelectionItem => ({ kind: 'assembly', id });
const part = (id: string): SelectionItem => ({ kind: 'part', id });
const gen = (assemblyId: string, roleKey: string): SelectionItem => ({
  kind: 'generatedPart',
  assemblyId,
  roleKey,
});

describe('keys and generated part ids', () => {
  it('keys are unique per kind and per role key', () => {
    expect(selectionKey(asm('A'))).toBe('assembly:A');
    expect(selectionKey(part('A'))).toBe('part:A');
    expect(selectionKey(gen('A', 'studs/field/3'))).toBe('generatedPart:A#studs/field/3');
    expect(
      new Set([asm('A'), part('A'), gen('A', 'x'), gen('A', 'y')].map(selectionKey)).size,
    ).toBe(4);
  });
  it('generated part ids round-trip, including role keys containing "#" and "/"', () => {
    expect(generatedPartId('A1', 'studs/field/3')).toBe('A1#studs/field/3');
    expect(parseGeneratedPartId('A1#studs/field/3')).toEqual({
      assemblyId: 'A1',
      roleKey: 'studs/field/3',
    });
    expect(parseGeneratedPartId('A1#opening:X#king')).toEqual({
      assemblyId: 'A1',
      roleKey: 'opening:X#king',
    });
  });
  it.each(['', 'noHash', '#leading', 'trailing#'])('rejects %j as a generated part id', (id) => {
    expect(parseGeneratedPartId(id)).toBeNull();
  });
});

describe('applySelection', () => {
  it('replace, add, toggle and remove', () => {
    let s = selectionOf([asm('A')]);
    s = applySelection(s, [asm('B')], 'add');
    expect(s.items.map(selectionKey)).toEqual(['assembly:A', 'assembly:B']);
    s = applySelection(s, [asm('A'), asm('C')], 'toggle');
    expect(s.items.map(selectionKey)).toEqual(['assembly:B', 'assembly:C']);
    s = applySelection(s, [asm('B')], 'remove');
    expect(s.items.map(selectionKey)).toEqual(['assembly:C']);
    s = applySelection(s, [asm('Z')], 'replace');
    expect(s.items.map(selectionKey)).toEqual(['assembly:Z']);
    expect(applySelection(s, [], 'replace')).toEqual(EMPTY_SELECTION);
  });
  it('never holds duplicates and keeps selection order', () => {
    const s = applySelection(
      selectionOf([asm('A'), asm('B')]),
      [asm('A'), asm('C'), asm('C')],
      'add',
    );
    expect(s.items.map(selectionKey)).toEqual(['assembly:A', 'assembly:B', 'assembly:C']);
  });
  it('returns the same object when nothing changes (cheap equality for UI)', () => {
    const s = selectionOf([asm('A')]);
    expect(applySelection(s, [asm('A')], 'add')).toBe(s);
    expect(applySelection(s, [asm('Q')], 'remove')).toBe(s);
    expect(applySelection(s, [], 'add')).toBe(s);
    expect(applySelection(s, [asm('A')], 'replace')).toBe(s);
  });
  it('answers membership questions', () => {
    const s = selectionOf([asm('A'), gen('A', 'x'), part('P')]);
    expect(isSelected(s, asm('A'))).toBe(true);
    expect(isSelected(s, asm('B'))).toBe(false);
    expect(selectedIds(s)).toEqual(['A', 'P']);
    expect(selectedIds(s, 'part')).toEqual(['P']);
    expect(selectedGeneratedParts(s)).toEqual([{ assemblyId: 'A', roleKey: 'x' }]);
    expect(single(s)).toBeUndefined();
    expect(single(selectionOf([asm('A')]))).toEqual(asm('A'));
    expect(single(EMPTY_SELECTION)).toBeUndefined();
  });
});

describe('existence and pruning', () => {
  it('prunes items whose entities are gone, keeping order, and returns the same object if nothing changed', () => {
    const h = setup();
    const a = makeAssembly(h);
    const p = makePart(h);
    unwrapOk(h.bus.dispatch({ type: 'assembly.create', payload: { assembly: a } }));
    unwrapOk(h.bus.dispatch({ type: 'part.create', payload: { part: p } }));
    const sel = selectionOf([
      asm(a.id),
      part(p.id),
      gen(a.id, 'joists/0'),
      asm('GONE'),
      { kind: 'level', id: 'GONE' },
    ]);
    const pruned = pruneSelection(sel, h.doc());
    expect(pruned.items.map(selectionKey)).toEqual([
      `assembly:${a.id}`,
      `part:${p.id}`,
      `generatedPart:${a.id}#joists/0`,
    ]);
    expect(pruneSelection(pruned, h.doc())).toBe(pruned);
  });
  it('checks every kind', () => {
    const h = setup();
    for (const kind of ['structure', 'level', 'assembly', 'part', 'annotation', 'group'] as const) {
      expect(itemExists(h.doc(), { kind, id: 'nope' })).toBe(false);
    }
    expect(itemExists(h.doc(), gen('nope', 'x'))).toBe(false);
  });
});

describe('drilling', () => {
  it('Tab-out turns generated and owned parts into their assembly, merging duplicates', () => {
    const h = setup();
    const a = makeAssembly(h);
    const owned = makePart(h, { ownerAssemblyId: a.id });
    const free = makePart(h);
    unwrapOk(h.bus.dispatch({ type: 'assembly.create', payload: { assembly: a } }));
    for (const p of [owned, free])
      unwrapOk(h.bus.dispatch({ type: 'part.create', payload: { part: p } }));
    const out = drillOut(
      selectionOf([gen(a.id, 'x'), gen(a.id, 'y'), part(owned.id), part(free.id), asm('Q')]),
      h.doc(),
    );
    expect(out.items.map(selectionKey)).toEqual([
      `assembly:${a.id}`,
      `part:${free.id}`,
      'assembly:Q',
    ]);
  });
  it('Tab-in replaces the selection with the given children', () => {
    expect(drillIn([gen('A', 'x'), gen('A', 'y')]).items).toHaveLength(2);
    expect(drillIn([])).toEqual(EMPTY_SELECTION);
  });
});

describe('SelectionStore', () => {
  it('selects, notifies, and does not notify for no-ops', () => {
    const s = new SelectionStore();
    const seen: number[] = [];
    const off = s.subscribe((st) => seen.push(st.selection.items.length));
    s.select([asm('A')]);
    s.select([asm('A')]); // no change
    s.select([asm('B')], 'add');
    s.select([asm('A')], 'toggle');
    s.clear();
    s.clear();
    off();
    expect(seen).toEqual([1, 2, 1, 0]);
  });
  it('tracks hover separately', () => {
    const s = new SelectionStore();
    s.hover(asm('A'));
    expect(s.state.getState().hovered).toEqual(asm('A'));
    expect(s.selection).toEqual(EMPTY_SELECTION);
  });
  it('set() replaces the selection wholesale', () => {
    const s = new SelectionStore();
    const sel = selectionOf([asm('A')]);
    s.set(sel);
    expect(s.selection).toBe(sel);
    s.set(sel);
    expect(s.selection).toBe(sel);
  });
  it('attached to a document, it drops deleted items and never counts as an edit', () => {
    const h = setup();
    const a = makeAssembly(h);
    const b = makeAssembly(h);
    for (const x of [a, b])
      unwrapOk(h.bus.dispatch({ type: 'assembly.create', payload: { assembly: x } }));
    const store = new SelectionStore();
    const detach = store.attach(h.store);
    store.select([asm(a.id), asm(b.id), gen(a.id, 'joists/0')]);
    store.hover(asm(a.id));
    const undoDepth = h.store.getState().undoLabels.length;
    const revision = h.store.getState().revision;

    unwrapOk(h.bus.dispatch({ type: 'assembly.delete', payload: { id: a.id } }));
    expect(store.selection.items.map(selectionKey)).toEqual([`assembly:${b.id}`]);
    expect(store.state.getState().hovered).toBeUndefined();

    h.bus.undo(); // the assembly comes back, the selection does not
    expect(store.selection.items.map(selectionKey)).toEqual([`assembly:${b.id}`]);

    // selecting is UI state: no revision, no undo step, not dirty
    h.store.markSaved();
    const before = h.store.getState();
    store.select([asm(a.id)]);
    expect(h.store.getState().revision).toBe(before.revision);
    expect(h.store.getState().undoLabels).toEqual(before.undoLabels);
    expect(h.store.isDirty()).toBe(false);
    expect(revision).toBeLessThan(before.revision);
    expect(undoDepth).toBeGreaterThanOrEqual(2);

    // once detached it no longer prunes
    detach();
    store.select([asm(a.id), asm(b.id)]);
    unwrapOk(h.bus.dispatch({ type: 'assembly.delete', payload: { id: b.id } }));
    expect(store.selection.items.map(selectionKey)).toContain(`assembly:${b.id}`);
  });
  it('keeps hover when its entity still exists', () => {
    const h = setup();
    const a = makeAssembly(h);
    unwrapOk(h.bus.dispatch({ type: 'assembly.create', payload: { assembly: a } }));
    const store = new SelectionStore();
    store.attach(h.store);
    store.hover(asm(a.id));
    unwrapOk(
      h.bus.dispatch({ type: 'assembly.update', payload: { id: a.id, patch: { name: 'x' } } }),
    );
    expect(store.state.getState().hovered).toEqual(asm(a.id));
  });
});
