import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { bundledCatalogs, CatalogResolver } from '@homecad/catalog';
import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type Assembly,
  type ProjectDocument,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { diffMaterialLists } from './diff';
import { buildMaterialList } from './material-list';
import { ALL_NEW_WORK } from './scope';

const FT = 304.8;
const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 });
const resolver = new CatalogResolver({ seed: bundledCatalogs() });

/** A project with two design options for the same deck: a 12×16 in pressure-treated and a 12×20 in cedar. */
function twoDecks() {
  const base = createEmptyProject({ name: 'Decks', ids, now: '2026-11-30T00:00:00Z' });
  const phase = base.phases.find((p) => p.kind === 'new')!.id;
  const setId = ids();
  const [oa, ob] = [ids(), ids()];
  const deck = (optionId: string, w: number, d: number, decking: string): Assembly =>
    ({
      id: ids(),
      type: 'deck',
      typeVersion: 1,
      phaseCreatedId: phase,
      optionId,
      host: { kind: 'site' },
      placement: TRANSFORM_IDENTITY,
      params: {
        outline: {
          outer: [
            { x: 0, y: 0 },
            { x: w, y: 0 },
            { x: w, y: d },
            { x: 0, y: d },
          ],
        },
        height: 900,
        decking: { item: decking },
      },
      relations: [],
      overrides: {},
    }) as Assembly;
  const a = deck(oa, 16 * FT, 12 * FT, 'decking.pt.5_4x6');
  const b = deck(ob, 20 * FT, 12 * FT, 'decking.cedar.5_4x6');
  const doc: ProjectDocument = {
    ...base,
    assemblies: { [a.id]: a, [b.id]: b },
    optionSets: { [setId]: { id: setId, name: 'Deck', optionIds: [oa, ob], primaryOptionId: oa } },
    options: {
      [oa]: { id: oa, setId, name: 'PT 16×12' },
      [ob]: { id: ob, setId, name: 'Cedar 20×12' },
    },
  };
  const parts = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolver).parts;
  const list = (optionId: string) =>
    buildMaterialList(
      doc,
      parts,
      resolver,
      { ...ALL_NEW_WORK, optionSelection: { [setId]: optionId } },
      { now: '2026-11-30T00:00:00Z' },
    ).list;
  return { listA: list(oa), listB: list(ob) };
}

describe('diffMaterialLists on two deck options', () => {
  const { listA, listB } = twoDecks();
  const diff = diffMaterialLists(listA, listB);

  it('each list buys only its own option', () => {
    expect(listA.lines.some((l) => l.lineKey.startsWith('decking.pt.5_4x6'))).toBe(true);
    expect(listA.lines.some((l) => l.lineKey.startsWith('decking.cedar.5_4x6'))).toBe(false);
    expect(listB.lines.some((l) => l.lineKey.startsWith('decking.cedar.5_4x6'))).toBe(true);
  });
  it('the diff says what only one option has, and what changes in quantity', () => {
    const kinds = (prefix: string) => diff.rows.find((r) => r.lineKey.startsWith(prefix))?.kind;
    expect(kinds('decking.pt.5_4x6')).toBe('removed');
    expect(kinds('decking.cedar.5_4x6')).toBe('added');
    expect(diff.counts.added).toBeGreaterThan(0);
    expect(diff.counts.removed).toBeGreaterThan(0);
    expect(diff.rows.some((r) => r.kind === 'changed')).toBe(true);
  });
  it('the cost difference is B less A, to the cent, and rows add up to it', () => {
    expect(diff.totalA).toBe(listA.total);
    expect(diff.totalB).toBe(listB.total);
    expect(diff.delta).toBeCloseTo(listB.total - listA.total, 6);
    expect(diff.delta).toBeGreaterThan(0); // cedar and a bigger deck cost more
    const sum = diff.rows.reduce((s, r) => s + r.delta, 0);
    expect(sum).toBeCloseTo(diff.delta, 2);
  });
  it('is sorted with the biggest change first, and comparing a list with itself changes nothing', () => {
    const d = diff.rows.map((r) => Math.abs(r.delta));
    expect([...d].sort((a, b) => b - a)).toEqual(d);
    const same = diffMaterialLists(listA, listA);
    expect(same.delta).toBe(0);
    expect(same.counts.same).toBe(listA.lines.length);
  });
});
