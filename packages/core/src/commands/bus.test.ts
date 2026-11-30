import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { CommandBus } from './bus';
import { defineCommand, type Command } from './types';
import { DocumentStore, type DocumentChange } from '../store/document-store';
import { at, makeAssembly, makePart, setup, unwrapOk } from './test-helpers';
import { builtinCommands } from './builtin';
import { createEmptyProject } from '../project/create';
import { createIdGenerator } from '../ids';

const rename = (name: string): Command => ({ type: 'project.rename', payload: { name } });

describe('registration and errors', () => {
  it('lists registered command types', () => {
    const { bus } = setup();
    expect(bus.has('assembly.create')).toBe(true);
    expect(bus.has('nope')).toBe(false);
    expect(bus.types()).toContain('part.delete');
  });
  it('refuses duplicate registration', () => {
    const { bus } = setup();
    expect(() =>
      bus.register(
        defineCommand({
          type: 'project.rename',
          payload: z.object({}),
          label: () => '',
          apply() {},
        }),
      ),
    ).toThrow(/already registered/);
  });
  it('rejects unknown commands without touching the document', () => {
    const { bus, doc } = setup();
    const before = doc();
    const r = bus.dispatch({ type: 'nope', payload: {} });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('UNKNOWN_COMMAND');
    expect(doc()).toBe(before);
  });
  it('rejects invalid payloads and says where', () => {
    const { bus } = setup();
    const r = bus.dispatch({ type: 'project.rename', payload: { name: '' } });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('INVALID_PAYLOAD');
      expect(r.error.message).toContain('name');
    }
  });
  it('wraps unexpected exceptions from handlers', () => {
    const { bus, doc } = setup();
    bus.register(
      defineCommand({
        type: 'test.boom',
        payload: z.object({}),
        label: () => 'Boom',
        apply() {
          throw new TypeError('kaboom');
        },
      }),
    );
    const before = doc();
    const r = bus.dispatch({ type: 'test.boom', payload: {} });
    expect(!r.ok && r.error.code).toBe('COMMAND_FAILED');
    expect(!r.ok && r.error.message).toBe('kaboom');
    expect(doc()).toBe(before);
  });
});

describe('dispatch, undo and redo', () => {
  it('applies a command and reports the affected entities', () => {
    const h = setup();
    const assembly = makeAssembly(h);
    const r = unwrapOk(h.bus.dispatch({ type: 'assembly.create', payload: { assembly } }));
    expect(r.affectedIds).toEqual([assembly.id]);
    expect(h.doc().assemblies[assembly.id]).toEqual(assembly);
    expect(h.bus.canUndo()).toBe(true);
  });
  it('undo restores the exact previous document, redo reapplies', () => {
    const h = setup();
    const before = h.doc();
    unwrapOk(h.bus.dispatch(rename('Renamed')));
    const after = h.doc();
    expect(after.name).toBe('Renamed');
    expect(h.bus.undo()).toBe(true);
    expect(h.doc()).toEqual(before);
    expect(h.bus.redo()).toBe(true);
    expect(h.doc()).toEqual(after);
  });
  it('tracks labels for the Undo/Redo menu', () => {
    const h = setup();
    unwrapOk(h.bus.dispatch(rename('A')));
    unwrapOk(h.bus.dispatch({ ...rename('B'), label: 'Custom label' }));
    expect(h.bus.undoLabel()).toBe('Custom label');
    expect(h.store.getState().undoLabels).toEqual(['Rename project to "A"', 'Custom label']);
    h.bus.undo();
    expect(h.bus.redoLabel()).toBe('Custom label');
    expect(h.store.getState().redoLabels).toEqual(['Custom label']);
    expect(h.bus.canRedo()).toBe(true);
  });
  it('clears redo history on a new command', () => {
    const h = setup();
    unwrapOk(h.bus.dispatch(rename('A')));
    h.bus.undo();
    expect(h.bus.canRedo()).toBe(true);
    unwrapOk(h.bus.dispatch(rename('B')));
    expect(h.bus.canRedo()).toBe(false);
  });
  it('undo/redo on empty stacks are harmless', () => {
    const h = setup();
    expect(h.bus.undo()).toBe(false);
    expect(h.bus.redo()).toBe(false);
  });
  it('a command that changes nothing leaves no history and emits nothing', () => {
    const h = setup();
    const events: DocumentChange[] = [];
    h.store.onChange((c) => events.push(c));
    const r = unwrapOk(h.bus.dispatch(rename('Test project')));
    expect(r.patches).toEqual([]);
    expect(h.bus.canUndo()).toBe(false);
    expect(events).toEqual([]);
  });
  it('trims history beyond maxHistory', () => {
    const h = setup({ maxHistory: 3 });
    for (const n of ['a', 'b', 'c', 'd', 'e']) unwrapOk(h.bus.dispatch(rename(n)));
    expect(h.store.getState().undoLabels).toHaveLength(3);
    while (h.bus.undo());
    expect(h.doc().name).toBe('b'); // two oldest steps were dropped
  });
});

describe('events and dirty tracking', () => {
  it('emits change events with cause, patches and affected ids', () => {
    const h = setup();
    const events: DocumentChange[] = [];
    h.store.onChange((c) => events.push(c));
    const assembly = makeAssembly(h);
    unwrapOk(h.bus.dispatch({ type: 'assembly.create', payload: { assembly } }));
    h.bus.undo();
    h.bus.redo();
    expect(events.map((e) => e.cause)).toEqual(['command', 'undo', 'redo']);
    expect(events.map((e) => e.revision)).toEqual([1, 2, 3]);
    for (const e of events) {
      expect(e.affectedIds).toEqual([assembly.id]);
      expect(e.sections).toEqual(['assemblies']);
    }
  });
  it('unsubscribes listeners', () => {
    const h = setup();
    let n = 0;
    const off = h.store.onChange(() => n++);
    unwrapOk(h.bus.dispatch(rename('A')));
    off();
    unwrapOk(h.bus.dispatch(rename('B')));
    expect(n).toBe(1);
  });
  it('notifies state subscribers', () => {
    const h = setup();
    const seen: string[] = [];
    const off = h.store.subscribe((s) => seen.push(s.doc.name));
    unwrapOk(h.bus.dispatch(rename('A')));
    off();
    expect(seen).toEqual(['A']);
  });
  it('knows when the document has unsaved changes, by position in the history', () => {
    const h = setup();
    expect(h.bus.isDirty()).toBe(false);
    unwrapOk(h.bus.dispatch(rename('A')));
    expect(h.bus.isDirty()).toBe(true);
    h.bus.markSaved();
    expect(h.bus.isDirty()).toBe(false);
    unwrapOk(h.bus.dispatch(rename('B')));
    expect(h.bus.isDirty()).toBe(true);
    h.bus.undo(); // back to the saved state: clean again
    expect(h.bus.isDirty()).toBe(false);
    h.bus.undo(); // past it: dirty
    expect(h.bus.isDirty()).toBe(true);
    h.bus.redo();
    expect(h.bus.isDirty()).toBe(false);
    h.bus.redo();
    expect(h.bus.isDirty()).toBe(true);
  });
  it('undoing a first edit back to a freshly loaded document is clean', () => {
    const h = setup();
    unwrapOk(h.bus.dispatch(rename('A')));
    h.bus.undo();
    expect(h.bus.isDirty()).toBe(false);
  });
  it('a new edit after undoing past the saved state keeps it dirty: that state can no longer be reached', () => {
    const h = setup();
    unwrapOk(h.bus.dispatch(rename('A')));
    h.bus.markSaved();
    h.bus.undo();
    expect(h.bus.isDirty()).toBe(true);
    unwrapOk(h.bus.dispatch(rename('Different')));
    h.bus.undo();
    expect(h.bus.isDirty()).toBe(true); // the saved "A" is gone from the history
    expect(h.doc().name).toBe('Test project');
  });
  it('editing after a save never folds into the saved step, even for a coalesced drag', () => {
    const h = setup();
    const a = makeAssembly(h);
    unwrapOk(h.bus.dispatch({ type: 'assembly.create', payload: { assembly: a } }));
    const drag = (x: number): Command => ({
      type: 'assembly.place',
      payload: { id: a.id, placement: at(x, 0) },
      coalesceKey: 'drag',
    });
    unwrapOk(h.bus.dispatch(drag(10)));
    h.bus.markSaved();
    unwrapOk(h.bus.dispatch(drag(20))); // same coalesce key, but the saved step must stay as it was
    expect(h.bus.isDirty()).toBe(true);
    h.bus.undo();
    expect(h.bus.isDirty()).toBe(false);
    expect(h.doc().assemblies[a.id]!.placement.position.x).toBe(10);
  });
  it('the revision-based store flag still means "anything changed since" (it ignores history position)', () => {
    const h = setup();
    unwrapOk(h.bus.dispatch(rename('A')));
    h.bus.markSaved();
    expect(h.store.isDirty()).toBe(false);
    h.bus.undo();
    expect(h.store.isDirty()).toBe(true);
  });
  it('loading a document forgets the old saved marker: the new document starts clean', () => {
    const h = setup();
    unwrapOk(h.bus.dispatch(rename('A')));
    h.bus.markSaved();
    expect(h.bus.isDirty()).toBe(false);
    h.bus.load(setup().doc());
    expect(h.bus.isDirty()).toBe(false); // was wrongly dirty: the empty history differed from the old saved step
    unwrapOk(h.bus.dispatch(rename('B')));
    expect(h.bus.isDirty()).toBe(true);
    h.bus.undo();
    expect(h.bus.isDirty()).toBe(false);
  });
  it('load replaces the document, clears history, and counts as saved', () => {
    const h = setup();
    unwrapOk(h.bus.dispatch(rename('A')));
    const other = setup().doc();
    const events: DocumentChange[] = [];
    h.store.onChange((c) => events.push(c));
    h.bus.load(other);
    expect(h.doc()).toBe(other);
    expect(h.bus.canUndo()).toBe(false);
    expect(h.store.isDirty()).toBe(false);
    expect(events[0]?.cause).toBe('load');
  });
});

describe('coalescing', () => {
  const drag = (id: string, x: number): Command => ({
    type: 'assembly.place',
    payload: { id, placement: at(x, 0) },
    coalesceKey: `drag:${id}`,
  });
  function withAssembly() {
    const h = setup();
    const assembly = makeAssembly(h);
    unwrapOk(h.bus.dispatch({ type: 'assembly.create', payload: { assembly } }));
    return { h, id: assembly.id };
  }

  it('merges a whole drag into one undo step', () => {
    const { h, id } = withAssembly();
    for (let x = 1; x <= 25; x++) unwrapOk(h.bus.dispatch(drag(id, x * 10)));
    expect(h.store.getState().undoLabels).toHaveLength(2); // create + one drag
    expect(h.doc().assemblies[id]!.placement.position.x).toBe(250);
    h.bus.undo();
    expect(h.doc().assemblies[id]!.placement.position.x).toBe(0); // whole drag undone at once
    h.bus.redo();
    expect(h.doc().assemblies[id]!.placement.position.x).toBe(250);
  });
  it('starts a new step after breakCoalescing', () => {
    const { h, id } = withAssembly();
    unwrapOk(h.bus.dispatch(drag(id, 10)));
    unwrapOk(h.bus.dispatch(drag(id, 20)));
    h.bus.breakCoalescing();
    unwrapOk(h.bus.dispatch(drag(id, 30)));
    expect(h.store.getState().undoLabels).toHaveLength(3);
    h.bus.undo();
    expect(h.doc().assemblies[id]!.placement.position.x).toBe(20);
  });
  it('does not merge across different keys or un-keyed commands', () => {
    const { h, id } = withAssembly();
    unwrapOk(h.bus.dispatch(drag(id, 10)));
    unwrapOk(h.bus.dispatch({ ...drag(id, 20), coalesceKey: 'other' }));
    unwrapOk(h.bus.dispatch({ type: 'assembly.place', payload: { id, placement: at(30, 0) } }));
    expect(h.store.getState().undoLabels).toHaveLength(4);
  });
  it('does not merge after an undo', () => {
    const { h, id } = withAssembly();
    unwrapOk(h.bus.dispatch(drag(id, 10)));
    unwrapOk(h.bus.dispatch(drag(id, 20)));
    h.bus.undo();
    unwrapOk(h.bus.dispatch(drag(id, 99)));
    expect(h.store.getState().undoLabels).toHaveLength(2);
    h.bus.undo();
    expect(h.doc().assemblies[id]!.placement.position.x).toBe(0);
  });
});

describe('transactions', () => {
  it('applies several commands as one undo step', () => {
    const h = setup();
    const a = makeAssembly(h);
    const p = makePart(h);
    const r = h.bus.transaction('Add deck with board', (tx) => {
      tx.dispatch({ type: 'assembly.create', payload: { assembly: a } });
      tx.dispatch({ type: 'part.create', payload: { part: { ...p, ownerAssemblyId: a.id } } });
    });
    expect(r.ok && [...r.value.affectedIds].sort()).toEqual([a.id, p.id].sort());
    expect(h.store.getState().undoLabels).toEqual(['Add deck with board']);
    h.bus.undo();
    expect(Object.keys(h.doc().assemblies)).toEqual([]);
    expect(Object.keys(h.doc().parts)).toEqual([]);
    h.bus.redo();
    expect(h.doc().parts[p.id]!.ownerAssemblyId).toBe(a.id);
  });
  it('later commands in a transaction can depend on earlier ones', () => {
    const h = setup();
    const a = makeAssembly(h);
    const r = h.bus.transaction('x', (tx) => {
      tx.dispatch({ type: 'assembly.create', payload: { assembly: a } });
      tx.dispatch({ type: 'assembly.place', payload: { id: a.id, placement: at(5, 5) } });
    });
    expect(r.ok).toBe(true);
    expect(h.doc().assemblies[a.id]!.placement.position.x).toBe(5);
  });
  it('is atomic: a failing command rolls everything back', () => {
    const h = setup();
    const before = h.doc();
    const events: DocumentChange[] = [];
    h.store.onChange((c) => events.push(c));
    const r = h.bus.transaction('Doomed', (tx) => {
      tx.dispatch(rename('Changed'));
      tx.dispatch({ type: 'assembly.place', payload: { id: h.ids(), placement: at(0, 0) } }); // does not exist
    });
    expect(!r.ok && r.error.code).toBe('NOT_FOUND');
    expect(h.doc()).toBe(before);
    expect(h.bus.canUndo()).toBe(false);
    expect(events).toEqual([]);
  });
  it('rolls back when the callback itself throws', () => {
    const h = setup();
    const before = h.doc();
    const r = h.bus.transaction('x', (tx) => {
      tx.dispatch(rename('Changed'));
      throw new Error('oops');
    });
    expect(!r.ok && r.error.message).toBe('oops');
    expect(h.doc()).toBe(before);
  });
  it('an empty transaction records nothing', () => {
    const h = setup();
    const r = h.bus.transaction('Nothing', () => {});
    expect(r.ok).toBe(true);
    expect(h.bus.canUndo()).toBe(false);
  });
  it('blocks re-entrant dispatch from inside a transaction', () => {
    const h = setup();
    let inner: unknown;
    h.bus.transaction('x', () => {
      inner = h.bus.dispatch(rename('sneaky'));
    });
    expect(inner).toMatchObject({ ok: false, error: { code: 'REENTRANT' } });
    expect(h.doc().name).toBe('Test project');
  });
  it('a transaction ends any coalescing run', () => {
    const h = setup();
    const a = makeAssembly(h);
    unwrapOk(h.bus.dispatch({ type: 'assembly.create', payload: { assembly: a } }));
    const drag = (x: number): Command => ({
      type: 'assembly.place',
      payload: { id: a.id, placement: at(x, 0) },
      coalesceKey: 'd',
    });
    unwrapOk(h.bus.dispatch(drag(1)));
    h.bus.transaction('t', (tx) => tx.dispatch(rename('R')));
    unwrapOk(h.bus.dispatch(drag(2)));
    expect(h.store.getState().undoLabels).toHaveLength(4);
  });
});

describe('document validation (validate: "full")', () => {
  const breaker = defineCommand({
    type: 'test.corrupt',
    payload: z.object({}),
    label: () => 'Corrupt',
    apply(d) {
      d.name = '';
    },
  });
  it('rejects a command that would leave the document invalid', () => {
    const h = setup({ validate: 'full' });
    h.bus.register(breaker);
    const before = h.doc();
    const r = h.bus.dispatch({ type: 'test.corrupt', payload: {} });
    expect(!r.ok && r.error.code).toBe('INVALID_DOCUMENT');
    expect(h.doc()).toBe(before);
    expect(h.bus.canUndo()).toBe(false);
  });
  it('also guards transactions', () => {
    const h = setup({ validate: 'full' });
    h.bus.register(breaker);
    const r = h.bus.transaction('x', (tx) => tx.dispatch({ type: 'test.corrupt', payload: {} }));
    expect(!r.ok && r.error.code).toBe('INVALID_DOCUMENT');
  });
  it('is off by default', () => {
    const store = new DocumentStore(setup().doc());
    const bus = new CommandBus(store).register(breaker);
    expect(bus.dispatch({ type: 'test.corrupt', payload: {} }).ok).toBe(true);
  });
});

describe('property: undo-all restores the original, redo-all restores the result', () => {
  type Op = readonly [kind: number, a: number, b: number];
  const ops = fc.array(fc.tuple(fc.integer({ min: 0, max: 8 }), fc.nat(50), fc.nat(50)), {
    minLength: 1,
    maxLength: 40,
  });

  it('holds for random command sequences and every step keeps the document valid', () => {
    fc.assert(
      fc.property(ops, (sequence: Op[]) => {
        const h = setup({ validate: 'full' });
        const original = h.doc();
        const assemblies: string[] = [];
        const parts: string[] = [];
        let applied = 0;
        const dispatch = (c: Command) => {
          const r = h.bus.dispatch(c);
          if (r.ok && r.value.patches.length > 0) applied++;
          return r;
        };
        for (const [kind, a, b] of sequence) {
          switch (kind) {
            case 0: {
              const asm = makeAssembly(h, { name: `A${a}` });
              if (dispatch({ type: 'assembly.create', payload: { assembly: asm } }).ok)
                assemblies.push(asm.id);
              break;
            }
            case 1: {
              const part = makePart(
                h,
                assemblies.length ? { ownerAssemblyId: assemblies[a % assemblies.length]! } : {},
              );
              if (dispatch({ type: 'part.create', payload: { part } }).ok) parts.push(part.id);
              break;
            }
            case 2:
              if (assemblies.length)
                dispatch({
                  type: 'assembly.place',
                  payload: { id: assemblies[a % assemblies.length]!, placement: at(a, b) },
                  coalesceKey: 'k',
                });
              break;
            case 3:
              if (assemblies.length)
                dispatch({
                  type: 'assembly.updateParams',
                  payload: { id: assemblies[a % assemblies.length]!, patch: { height: b } },
                });
              break;
            case 4:
              if (assemblies.length)
                dispatch({
                  type: 'assembly.setOverride',
                  payload: {
                    id: assemblies[a % assemblies.length]!,
                    roleKey: `studs/field/${b % 5}`,
                    override: b % 2 ? { suppress: true } : null,
                  },
                });
              break;
            case 5:
              if (assemblies.length) {
                const id = assemblies.splice(a % assemblies.length, 1)[0]!;
                dispatch({ type: 'assembly.delete', payload: { id } });
              }
              break;
            case 6:
              if (parts.length)
                dispatch({
                  type: 'part.place',
                  payload: { id: parts[a % parts.length]!, transform: at(b, a) },
                });
              break;
            case 7:
              dispatch(rename(`Name ${a}`));
              break;
            case 8:
              h.bus.breakCoalescing();
              break;
          }
        }
        const final = h.doc();
        expect(applied).toBeGreaterThanOrEqual(0);
        while (h.bus.undo());
        expect(h.doc()).toEqual(original);
        while (h.bus.redo());
        expect(h.doc()).toEqual(final);
      }),
      { numRuns: 150 },
    );
  });
});

describe('history listing', () => {
  it('lists undo steps oldest first and redo steps next first, and only changes identity when the history does', () => {
    const h = setup();
    const empty = h.bus.history();
    expect(empty).toEqual({ undo: [], redo: [] });
    expect(h.bus.history()).toBe(empty);
    h.bus.dispatch({ type: 'project.rename', payload: { name: 'A' } });
    h.bus.dispatch({ type: 'project.rename', payload: { name: 'B' } });
    const two = h.bus.history();
    expect(two.undo).toHaveLength(2);
    expect(h.bus.history()).toBe(two);
    h.bus.undo();
    expect(h.bus.history().undo).toHaveLength(1);
    expect(h.bus.history().redo).toHaveLength(1);
  });
  it('undoSteps and redoSteps stop at the ends', () => {
    const h = setup();
    for (const n of ['A', 'B', 'C'])
      h.bus.dispatch({ type: 'project.rename', payload: { name: n } });
    expect(h.bus.undoSteps(2)).toBe(2);
    expect(h.doc().name).toBe('A');
    expect(h.bus.undoSteps(10)).toBe(1);
    expect(h.bus.redoSteps(10)).toBe(3);
    expect(h.doc().name).toBe('C');
    expect(h.bus.redoSteps(1)).toBe(0);
  });
});

describe('guard', () => {
  it('refuses a command with a message and leaves the document alone', () => {
    const store = new DocumentStore(
      createEmptyProject({
        name: 'T',
        ids: createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 }),
        now: '2026-11-30T00:00:00Z',
      }),
    );
    const bus = new CommandBus(store, {
      guard: (c) => (c.type === 'project.rename' ? 'Not now' : null),
    }).registerAll(builtinCommands);
    const r = bus.dispatch({ type: 'project.rename', payload: { name: 'Other' } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatchObject({ code: 'LOCKED', message: 'Not now' });
    expect(store.getDoc().name).toBe('T');
    expect(bus.dispatch({ type: 'settings.update', payload: { patch: {} } }).ok).toBe(true);
  });
});
