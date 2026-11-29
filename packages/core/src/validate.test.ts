import { describe, expect, it } from 'vitest';
import type { CatalogItem, ProjectDocument } from './index';
import { validateDocument } from './validate';

const base = { phaseCreatedId: 'ph' };
const item = (kind: CatalogItem['kind']): CatalogItem =>
  ({ id: `x.${kind}`, kind }) as unknown as CatalogItem;
const lookup = (id: string): CatalogItem | undefined =>
  ({ 'x.linear': item('linear'), 'x.sheet': item('sheet'), 'x.unit': item('unit') })[id];
const doc = (patch: Record<string, unknown>): ProjectDocument =>
  ({
    parts: {},
    assemblies: {},
    levels: {},
    structures: {},
    ...patch,
  }) as unknown as ProjectDocument;
const codes = (d: ProjectDocument) => validateDocument(d, lookup).map((x) => x.code);

describe('validateDocument', () => {
  it('a healthy project has no problems', () => {
    const d = doc({
      parts: {
        P: { ...base, id: 'P', catalogItemId: 'x.linear', dims: { kind: 'linear', length: 1 } },
      },
      structures: { S: { id: 'S' } },
      levels: { L: { id: 'L', structureId: 'S' } },
      assemblies: { A: { ...base, id: 'A', type: 'wall', host: { kind: 'level', levelId: 'L' } } },
    });
    expect(validateDocument(d, lookup)).toEqual([]);
  });
  it('an unknown catalog item is a warning on the part', () => {
    const r = validateDocument(
      doc({ parts: { P: { ...base, id: 'P', catalogItemId: 'nope.x', dims: { kind: 'unit' } } } }),
      lookup,
    );
    expect(r).toEqual([
      expect.objectContaining({ severity: 'warning', code: 'PART_UNKNOWN_ITEM', entityId: 'P' }),
    ]);
  });
  it.each([
    ['linear', 'x.sheet', true],
    ['sheet', 'x.sheet', false],
    ['unit', 'x.unit', false],
    ['cutUnit', 'x.unit', false],
    ['cutUnit', 'x.linear', true],
    ['bulk', 'x.unit', true],
  ])('%s dims on %s: mismatch=%s', (dims, itemId, bad) => {
    const d = doc({
      parts: { P: { ...base, id: 'P', catalogItemId: itemId, dims: { kind: dims } } },
    });
    expect(codes(d).includes('PART_KIND_MISMATCH')).toBe(bad);
  });
  it('finds missing owners and hosts', () => {
    const d = doc({
      parts: {
        P: {
          ...base,
          id: 'P',
          catalogItemId: 'x.unit',
          dims: { kind: 'unit' },
          ownerAssemblyId: 'GONE',
          hostRef: { kind: 'level', levelId: 'NOLEVEL' },
        },
      },
      assemblies: {
        A: { ...base, id: 'A', type: 'wall', host: { kind: 'level', levelId: 'NOLEVEL' } },
        B: { ...base, id: 'B', type: 'wall', host: { kind: 'assembly', assemblyId: 'GONE' } },
      },
    });
    expect(codes(d).sort()).toEqual([
      'HOST_MISSING',
      'HOST_MISSING',
      'HOST_MISSING',
      'PART_OWNER_MISSING',
    ]);
  });
  it('reports a hosting loop once', () => {
    const d = doc({
      assemblies: {
        A: { ...base, id: 'A', type: 'wall', host: { kind: 'assembly', assemblyId: 'B' } },
        B: { ...base, id: 'B', type: 'wall', host: { kind: 'assembly', assemblyId: 'A' } },
        C: { ...base, id: 'C', type: 'wall', host: { kind: 'assembly', assemblyId: 'A' } }, // hangs off the loop
      },
    });
    const r = validateDocument(d, lookup).filter((x) => x.code === 'HOST_CYCLE');
    expect(r).toHaveLength(1);
    expect([...r[0]!.relatedIds!].sort()).toEqual(['A', 'B']);
  });
  it('a level without its structure is an error', () => {
    expect(codes(doc({ levels: { L: { id: 'L', structureId: 'GONE' } } }))).toEqual([
      'LEVEL_ORPHAN',
    ]);
  });
  it('lists errors before warnings', () => {
    const d = doc({
      parts: {
        W: { ...base, id: 'W', catalogItemId: 'nope', dims: { kind: 'unit' } },
        E: { ...base, id: 'E', catalogItemId: 'x.sheet', dims: { kind: 'linear', length: 1 } },
      },
    });
    expect(validateDocument(d, lookup).map((x) => x.severity)).toEqual(['error', 'warning']);
  });
});
