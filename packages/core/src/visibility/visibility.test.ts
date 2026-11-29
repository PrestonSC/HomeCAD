import { describe, expect, it } from 'vitest';
import { makeAssembly, makePart, setup, unwrapOk, type Harness } from '../commands/test-helpers';
import type { Phase, ProjectDocument } from '../schema';
import {
  classifyPhase,
  phaseStyleFor,
  phaseVisibility,
  type PhaseCategory,
  type PhaseFilter,
  type PhaseStyle,
} from './phase';
import {
  contextFromSettings,
  contextFromView,
  createVisibilityEvaluator,
  type VisibilityContext,
} from './visibility';

const FILTERS: PhaseFilter[] = ['complete', 'existingDemo', 'newOnly', 'allPhases'];

/** Existing (order 0) and Deck (order 1) are the harness's own phases, so default ids on new entities stay valid. */
function threePhases(h: Harness) {
  const [existing, p1, p2] = [h.existingPhaseId, h.newPhaseId, h.ids()] as [string, string, string];
  const phases: Phase[] = [
    { id: existing, name: 'Existing', kind: 'existing', order: 0 },
    { id: p1, name: 'Deck', kind: 'new', order: 1 },
    { id: p2, name: 'Basement', kind: 'new', order: 2 },
  ];
  return { existing, p1, p2, phases };
}

describe('phase classification', () => {
  const h = setup();
  const { existing, p1, p2, phases } = threePhases(h);
  const cls = (created: string, dem: string | null | undefined, view: string) =>
    classifyPhase(phases, created, dem, view);

  it.each<[string, string, string | null, string, PhaseCategory]>([
    ['existing, viewed in phase 1', 'existing', null, 'p1', 'existing'],
    ['existing, viewed while still in Existing', 'existing', null, 'existing', 'existing'],
    ['existing, demolished in the viewed phase', 'existing', 'p1', 'p1', 'demolishedHere'],
    ['existing, demolished in an earlier phase', 'existing', 'p1', 'p2', 'demolishedEarlier'],
    ['existing, demolished in a later phase: still standing', 'existing', 'p2', 'p1', 'existing'],
    ['new in the viewed phase', 'p1', null, 'p1', 'newHere'],
    ['new in an earlier phase', 'p1', null, 'p2', 'newEarlier'],
    ['new, demolished later: still standing', 'p1', 'p2', 'p1', 'newHere'],
    ['new, demolished in the viewed phase', 'p1', 'p2', 'p2', 'demolishedHere'],
    ['created in a later phase', 'p2', null, 'p1', 'notYet'],
    ['created in a later phase, viewed in Existing', 'p1', null, 'existing', 'notYet'],
    ['created and demolished in the same phase', 'p1', 'p1', 'p1', 'never'],
    ['created and demolished in the same phase, viewed later', 'p1', 'p1', 'p2', 'never'],
    ['demolished before it was created (bad data)', 'p2', 'p1', 'p2', 'never'],
  ])('%s', (_name, created, dem, view, expected) => {
    const id = { existing, p1, p2 } as Record<string, string>;
    expect(cls(id[created]!, dem ? id[dem]! : null, id[view]!)).toBe(expected);
  });

  it('copes with unknown ids: a missing creation phase never draws; a missing demolition phase never demolishes', () => {
    expect(cls('NOPE', null, p1)).toBe('notYet');
    expect(cls(existing, 'NOPE', p1)).toBe('existing');
    expect(cls(p1, null, 'NOPE')).toBe('newEarlier'); // unknown view phase = end of project
  });
});

describe('phase filters: the truth table from remodel-phasing-and-options.md', () => {
  // rows = category, columns = filters (complete, existingDemo, newOnly, allPhases)
  const TABLE: Record<PhaseCategory, [PhaseStyle, PhaseStyle, PhaseStyle, PhaseStyle]> = {
    existing: ['normal', 'ghost', 'hidden', 'ghost'],
    demolishedHere: ['hidden', 'demolished', 'hidden', 'demolished'],
    newHere: ['normal', 'hidden', 'normal', 'highlight'],
    newEarlier: ['normal', 'ghost', 'ghost', 'normal'],
    demolishedEarlier: ['hidden', 'hidden', 'hidden', 'demolished'],
    notYet: ['hidden', 'hidden', 'hidden', 'hidden'],
    never: ['hidden', 'hidden', 'hidden', 'hidden'],
  };
  for (const [category, styles] of Object.entries(TABLE) as Array<[PhaseCategory, PhaseStyle[]]>) {
    FILTERS.forEach((filter, i) => {
      it(`${category} under "${filter}" is ${styles[i]}`, () => {
        expect(phaseStyleFor(category, filter)).toBe(styles[i]);
      });
    });
  }
  it('phaseVisibility combines classification and style', () => {
    const h = setup();
    const { existing, p1, phases } = threePhases(h);
    expect(phaseVisibility(phases, existing, p1, p1, 'existingDemo')).toEqual({
      category: 'demolishedHere',
      style: 'demolished',
    });
    expect(phaseVisibility(phases, p1, null, p1, 'allPhases')).toEqual({
      category: 'newHere',
      style: 'highlight',
    });
  });
});

// ───────────────────────────── whole-document visibility ─────────────────────────────

function world() {
  const h = setup();
  const { existing, p1, phases } = threePhases(h);
  const setId = h.ids();
  const optA = h.ids();
  const optB = h.ids();
  const layerOn = h.ids();
  const layerOff = h.ids();
  const base: ProjectDocument = {
    ...h.doc(),
    phases,
    settings: { ...h.doc().settings, currentPhaseId: p1 },
    optionSets: {
      [setId]: { id: setId, name: 'Deck design', optionIds: [optA, optB], primaryOptionId: optA },
    },
    options: {
      [optA]: { id: optA, setId, name: 'Composite' },
      [optB]: { id: optB, setId, name: 'Cedar' },
    },
    layers: {
      [layerOn]: { id: layerOn, name: 'Deck', visible: true },
      [layerOff]: { id: layerOff, name: 'Hidden', visible: false },
    },
  };
  h.bus.load(base);
  return { h, existing, p1, setId, optA, optB, layerOn, layerOff };
}
const add = (h: Harness, a: ReturnType<typeof makeAssembly>) =>
  unwrapOk(h.bus.dispatch({ type: 'assembly.create', payload: { assembly: a } }));
const ctx = (h: Harness, patch: Partial<VisibilityContext> = {}): VisibilityContext => ({
  ...contextFromSettings(h.doc()),
  ...patch,
});

describe('visibility: phases', () => {
  it('shows new work, hides existing in "new only", and ghosts it in "existing + demo"', () => {
    const w = world();
    const wall = makeAssembly(w.h, { phaseCreatedId: w.existing });
    const deck = makeAssembly(w.h, { phaseCreatedId: w.p1 });
    add(w.h, wall);
    add(w.h, deck);
    const at = (filter: PhaseFilter) =>
      createVisibilityEvaluator(w.h.doc(), ctx(w.h, { phaseFilter: filter }));
    expect(at('complete').entity('assembly', wall.id)).toEqual({ visible: true, style: 'normal' });
    expect(at('newOnly').entity('assembly', wall.id)).toMatchObject({
      visible: false,
      reason: 'phase',
    });
    expect(at('newOnly').entity('assembly', deck.id)).toEqual({ visible: true, style: 'normal' });
    expect(at('existingDemo').entity('assembly', wall.id)).toEqual({
      visible: true,
      style: 'ghost',
    });
    expect(at('existingDemo').entity('assembly', deck.id)).toMatchObject({ visible: false });
    expect(at('allPhases').entity('assembly', deck.id)).toEqual({
      visible: true,
      style: 'highlight',
    });
  });
  it('draws a demolished entity red-dashed in the demolition view and hides it in the finished view', () => {
    const w = world();
    const old = makeAssembly(w.h, { phaseCreatedId: w.existing, phaseDemolishedId: w.p1 });
    add(w.h, old);
    expect(
      createVisibilityEvaluator(w.h.doc(), ctx(w.h, { phaseFilter: 'existingDemo' })).entity(
        'assembly',
        old.id,
      ),
    ).toEqual({ visible: true, style: 'demolished' });
    expect(
      createVisibilityEvaluator(w.h.doc(), ctx(w.h, { phaseFilter: 'complete' })).entity(
        'assembly',
        old.id,
      ),
    ).toMatchObject({ visible: false, reason: 'phase' });
  });
  it('viewing an earlier phase hides what comes later', () => {
    const w = world();
    const deck = makeAssembly(w.h, { phaseCreatedId: w.p1 });
    add(w.h, deck);
    expect(
      createVisibilityEvaluator(w.h.doc(), ctx(w.h, { phaseId: w.existing })).entity(
        'assembly',
        deck.id,
      ),
    ).toMatchObject({ visible: false, reason: 'phase' });
  });
  it('per-part phases (a stud demolished by a new window) apply to generated parts', () => {
    const w = world();
    const wall = makeAssembly(w.h, { phaseCreatedId: w.existing, type: 'wall' });
    add(w.h, wall);
    const ev = (filter: PhaseFilter) =>
      createVisibilityEvaluator(w.h.doc(), ctx(w.h, { phaseFilter: filter }));
    expect(ev('complete').generatedPart(wall.id, 'studs/field/3')).toEqual({
      visible: true,
      style: 'normal',
    });
    expect(
      ev('complete').generatedPart(wall.id, 'studs/field/3', { phaseDemolishedId: w.p1 }),
    ).toMatchObject({ visible: false, reason: 'phase' });
    expect(
      ev('existingDemo').generatedPart(wall.id, 'studs/field/3', { phaseDemolishedId: w.p1 }),
    ).toEqual({ visible: true, style: 'demolished' });
    expect(ev('complete').generatedPart(wall.id, 'king/left', { phaseCreatedId: w.p1 })).toEqual({
      visible: true,
      style: 'normal',
    }); // new framing for the opening
    expect(
      ev('existingDemo').generatedPart(wall.id, 'king/left', { phaseCreatedId: w.p1 }),
    ).toMatchObject({ visible: false });
  });
});

describe('visibility: options', () => {
  it('shows entities in the selected option and always the unassigned ones', () => {
    const w = world();
    const composite = makeAssembly(w.h, { optionId: w.optA });
    const cedar = makeAssembly(w.h, { optionId: w.optB });
    const common = makeAssembly(w.h);
    for (const a of [composite, cedar, common]) add(w.h, a);
    const pick = (sel: Record<string, string>) =>
      createVisibilityEvaluator(w.h.doc(), ctx(w.h, { optionSelection: sel }));
    expect(pick({ [w.setId]: w.optB }).entity('assembly', cedar.id).visible).toBe(true);
    expect(pick({ [w.setId]: w.optB }).entity('assembly', composite.id)).toMatchObject({
      visible: false,
      reason: 'option',
    });
    expect(pick({ [w.setId]: w.optB }).entity('assembly', common.id).visible).toBe(true);
  });
  it("falls back to the set's primary option when nothing is selected", () => {
    const w = world();
    const composite = makeAssembly(w.h, { optionId: w.optA });
    const cedar = makeAssembly(w.h, { optionId: w.optB });
    add(w.h, composite);
    add(w.h, cedar);
    const ev = createVisibilityEvaluator(w.h.doc(), ctx(w.h, { optionSelection: {} }));
    expect(ev.entity('assembly', composite.id).visible).toBe(true);
    expect(ev.entity('assembly', cedar.id).visible).toBe(false);
  });
  it('hides entities that point at a missing option', () => {
    const w = world();
    const orphan = makeAssembly(w.h);
    add(w.h, orphan);
    w.h.bus.load({
      ...w.h.doc(),
      assemblies: { [orphan.id]: { ...w.h.doc().assemblies[orphan.id]!, optionId: w.h.ids() } },
    });
    expect(
      createVisibilityEvaluator(w.h.doc(), ctx(w.h)).entity('assembly', orphan.id),
    ).toMatchObject({ visible: false, reason: 'option' });
  });
});

describe('visibility: layers, flags and view overrides', () => {
  it('hides entities on an invisible layer and honours per-view hidden layers', () => {
    const w = world();
    const onLayer = makeAssembly(w.h, { layerId: w.layerOn });
    const offLayer = makeAssembly(w.h, { layerId: w.layerOff });
    add(w.h, onLayer);
    add(w.h, offLayer);
    const ev = createVisibilityEvaluator(w.h.doc(), ctx(w.h));
    expect(ev.entity('assembly', onLayer.id).visible).toBe(true);
    expect(ev.entity('assembly', offLayer.id)).toMatchObject({ visible: false, reason: 'layer' });
    const viewHidden = createVisibilityEvaluator(
      w.h.doc(),
      ctx(w.h, { hiddenLayerIds: [w.layerOn] }),
    );
    expect(viewHidden.entity('assembly', onLayer.id)).toMatchObject({
      visible: false,
      reason: 'layer',
    });
  });
  it('honours the hidden flag unless includeHidden', () => {
    const w = world();
    const a = makeAssembly(w.h, { hidden: true });
    add(w.h, a);
    expect(createVisibilityEvaluator(w.h.doc(), ctx(w.h)).entity('assembly', a.id)).toMatchObject({
      visible: false,
      reason: 'flag',
    });
    expect(
      createVisibilityEvaluator(w.h.doc(), ctx(w.h, { includeHidden: true })).entity(
        'assembly',
        a.id,
      ).visible,
    ).toBe(true);
  });
  it('honours entities and generated parts hidden by a view', () => {
    const w = world();
    const a = makeAssembly(w.h);
    add(w.h, a);
    const ev = createVisibilityEvaluator(
      w.h.doc(),
      ctx(w.h, { hiddenEntityIds: [a.id, `${a.id}#joists/0`] }),
    );
    expect(ev.entity('assembly', a.id)).toMatchObject({ visible: false, reason: 'view' });
    const other = createVisibilityEvaluator(
      w.h.doc(),
      ctx(w.h, { hiddenEntityIds: [`${a.id}#joists/0`] }),
    );
    expect(other.generatedPart(a.id, 'joists/0')).toMatchObject({ visible: false, reason: 'view' });
    expect(other.generatedPart(a.id, 'joists/1').visible).toBe(true);
  });
  it('builds a context from a saved view', () => {
    const w = world();
    const viewId = w.h.ids();
    const view = {
      id: viewId,
      name: 'v',
      kind: 'plan' as const,
      camera: {
        position: { x: 0, y: 0, z: 1 },
        target: { x: 0, y: 0, z: 0 },
        up: { x: 0, y: 1, z: 0 },
      },
      phaseId: w.existing,
      phaseFilter: 'newOnly' as const,
      optionSelection: { [w.setId]: w.optB },
      style: 'shaded' as const,
      hiddenLayerIds: [w.layerOn],
      hiddenEntityIds: ['x'],
    };
    expect(contextFromView(w.h.doc(), view)).toEqual({
      phaseId: w.existing,
      phaseFilter: 'newOnly',
      optionSelection: { [w.setId]: w.optB },
      hiddenLayerIds: [w.layerOn],
      hiddenEntityIds: ['x'],
    });
    expect(
      contextFromView(w.h.doc(), {
        ...view,
        phaseFilter: undefined,
        hiddenLayerIds: undefined,
        hiddenEntityIds: undefined,
      }).phaseFilter,
    ).toBe('complete');
  });
});

describe('visibility: hosts and owners', () => {
  it('hiding a host hides everything on it, and says why', () => {
    const w = world();
    const deck = makeAssembly(w.h, { hidden: true });
    const stair = makeAssembly(w.h, { host: { kind: 'assembly', assemblyId: deck.id } });
    const part = makePart(w.h, { ownerAssemblyId: deck.id });
    const onStair = makePart(w.h, { hostRef: { kind: 'assembly', assemblyId: stair.id } });
    add(w.h, deck);
    add(w.h, stair);
    for (const p of [part, onStair])
      unwrapOk(w.h.bus.dispatch({ type: 'part.create', payload: { part: p } }));
    const ev = createVisibilityEvaluator(w.h.doc(), ctx(w.h));
    expect(ev.entity('assembly', stair.id)).toMatchObject({ visible: false, reason: 'ancestor' });
    expect(ev.entity('part', part.id)).toMatchObject({ visible: false, reason: 'ancestor' });
    expect(ev.entity('part', onStair.id)).toMatchObject({ visible: false, reason: 'ancestor' });
    expect(ev.generatedPart(deck.id, 'joists/0')).toMatchObject({
      visible: false,
      reason: 'ancestor',
    });
  });
  it('a hidden structure hides its levels and what stands on them', () => {
    const w = world();
    const structureId = w.h.ids();
    const levelId = w.h.ids();
    unwrapOk(
      w.h.bus.dispatch({
        type: 'structure.create',
        payload: {
          structure: {
            id: structureId,
            kind: 'house',
            hidden: true,
            phaseCreatedId: w.existing,
            transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            levelIds: [],
          },
        },
      }),
    );
    unwrapOk(
      w.h.bus.dispatch({
        type: 'level.create',
        payload: {
          level: {
            id: levelId,
            structureId,
            phaseCreatedId: w.existing,
            elevation: 0,
            height: 2700,
          },
        },
      }),
    );
    const wall = makeAssembly(w.h, {
      type: 'wall',
      phaseCreatedId: w.existing,
      host: { kind: 'level', levelId },
    });
    add(w.h, wall);
    const ev = createVisibilityEvaluator(w.h.doc(), ctx(w.h));
    expect(ev.entity('level', levelId)).toMatchObject({ visible: false, reason: 'ancestor' });
    expect(ev.entity('assembly', wall.id)).toMatchObject({ visible: false, reason: 'ancestor' });
  });
  it('site-hosted entities are never hidden by their host', () => {
    const w = world();
    const a = makeAssembly(w.h);
    add(w.h, a);
    expect(createVisibilityEvaluator(w.h.doc(), ctx(w.h)).entity('assembly', a.id).visible).toBe(
      true,
    );
  });
  it('survives a hosting cycle without recursing forever', () => {
    const w = world();
    const a = makeAssembly(w.h);
    const b = makeAssembly(w.h);
    const cyc = {
      ...w.h.doc(),
      assemblies: {
        [a.id]: { ...a, host: { kind: 'assembly' as const, assemblyId: b.id } },
        [b.id]: { ...b, host: { kind: 'assembly' as const, assemblyId: a.id } },
      },
    };
    expect(
      createVisibilityEvaluator(cyc, contextFromSettings(cyc)).entity('assembly', a.id).visible,
    ).toBe(true);
  });
  it('treats unknown ids as visible (nothing to hide)', () => {
    const w = world();
    const ev = createVisibilityEvaluator(w.h.doc(), ctx(w.h));
    for (const kind of ['structure', 'level', 'assembly', 'part', 'annotation', 'group'] as const)
      expect(ev.entity(kind, 'MISSING').visible).toBe(true);
    expect(ev.generatedPart('MISSING', 'x').visible).toBe(true);
  });
  it('is memoized: repeated lookups return the same result object', () => {
    const w = world();
    const a = makeAssembly(w.h);
    add(w.h, a);
    const ev = createVisibilityEvaluator(w.h.doc(), ctx(w.h));
    expect(ev.entity('assembly', a.id)).toBe(ev.entity('assembly', a.id));
  });
});
