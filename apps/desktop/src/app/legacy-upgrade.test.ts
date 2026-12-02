import { resolverForProject } from '@homecad/catalog';
import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type Part,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { upgradeLegacyParts } from './legacy-upgrade';

const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 });
const base = createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00Z' });
const part = (catalogItemId: string, x: number): Part =>
  ({
    id: ids(),
    phaseCreatedId: base.phases[0]!.id,
    catalogItemId,
    transform: { ...TRANSFORM_IDENTITY, position: { x, y: 0, z: 0 } },
    dims: { kind: 'unit' },
    ops: [],
  }) as Part;

describe('old projects keep their furniture', () => {
  it('turns a hand-placed bed into a furnishing in the same place, and leaves other parts alone', () => {
    const bed = part('furniture.bed-queen', 1500);
    const post = part('fastener.screw.deck-3_0in', 0);
    const doc = { ...base, parts: { [bed.id]: bed, [post.id]: post } };
    const r = upgradeLegacyParts(doc, resolverForProject(doc), ids);
    expect(r.changed).toBe(1);
    expect(Object.keys(r.doc.parts)).toEqual([post.id]);
    const a = Object.values(r.doc.assemblies)[0]!;
    expect(a.type).toBe('furnishing');
    expect(a.params['item']).toBe('furniture.bed-queen');
    expect(a.placement.position.x).toBe(1500);
  });
  it('does nothing, and returns the same document, when there is nothing to do', () => {
    const r = upgradeLegacyParts(base, resolverForProject(base), ids);
    expect(r.changed).toBe(0);
    expect(r.doc).toBe(base);
  });
});
