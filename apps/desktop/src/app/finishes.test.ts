import { createEmptyProject, createIdGenerator } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { finishAssembly, finishesFor, finishesOn } from './finishes';

const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 });
const doc = createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00Z' });

describe('finishes', () => {
  it('offers what suits each kind of surface', () => {
    expect(finishesFor({ kind: 'wall' })).toEqual(['paint', 'tile', 'veneer', 'trimRun', 'crown']);
    expect(finishesFor({ kind: 'floor' })).toEqual(['flooring', 'tile']);
    expect(finishesFor({ kind: 'ceiling' })).toEqual(['paint']);
    expect(finishesFor({ kind: 'other' })).toEqual([]);
  });
  it('makes a finish assembly on the surfaces with the generator’s defaults', () => {
    const a = finishAssembly(doc, 'paint', ['w1#interior', 'w2#interior'], ids);
    expect(a.type).toBe('paint');
    expect(a.name).toBe('Paint 1');
    expect(a.params).toMatchObject({
      surfaces: ['w1#interior', 'w2#interior'],
      product: { coats: 2 },
    });
  });
  it('finds the finishes already on an assembly', () => {
    const paint = finishAssembly(doc, 'paint', ['w1#interior'], ids);
    const d = { ...doc, assemblies: { [paint.id]: paint } };
    expect(finishesOn(d, 'w1')).toHaveLength(1);
    expect(finishesOn(d, 'w2')).toHaveLength(0);
  });

  it('crown molding is a trim run hung from the top of the wall', () => {
    const c = finishAssembly(doc, 'crown', ['w1#interior'], ids);
    expect(c.type).toBe('trimRun');
    expect(c.name).toMatch(/Crown molding/);
    expect(c.params).toMatchObject({ item: 'trim.crown-3_5', from: 'top' });
  });
});
