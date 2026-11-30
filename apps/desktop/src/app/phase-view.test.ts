import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type Part,
  type PhaseFilter,
} from '@homecad/core';
import { resolvePart } from '@homecad/geometry';
import { describe, expect, it } from 'vitest';
import { phasedParts } from './phase-view';

const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 });
const base = createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00Z' });
const existing = base.phases.find((p) => p.kind === 'existing')!.id;
const phase1 = base.phases.find((p) => p.kind === 'new')!.id;
const phase2 = ids();
const phases = [...base.phases, { id: phase2, name: 'Phase 2', kind: 'new' as const, order: 2 }];

const mk = (made: string, gone: string | null): Part =>
  ({
    id: ids(),
    phaseCreatedId: made,
    phaseDemolishedId: gone,
    catalogItemId: 'lumber.spf.2x4',
    transform: TRANSFORM_IDENTITY,
    dims: { kind: 'linear', length: 1000 },
    ops: [],
  }) as Part;

// we are working in phase 2
const kept = mk(existing, null); // existing, still standing
const torn = mk(existing, phase2); // existing, demolished in this phase
const fresh = mk(phase2, null); // new in this phase
const earlier = mk(phase1, null); // new in an earlier phase
const doc = {
  ...base,
  phases,
  settings: { ...base.settings, currentPhaseId: phase2 },
  parts: Object.fromEntries([kept, torn, fresh, earlier].map((p) => [p.id, p])),
};
const resolved = [kept, torn, fresh, earlier].map((p) => resolvePart(p, undefined));

/** What each of the four looks like under a filter: the table in remodel-phasing-and-options.md. */
const look = (filter: PhaseFilter): string[] => {
  const { shown } = phasedParts(doc, resolved, filter);
  const style = (p: Part): string => {
    const hit = shown.find((s) => s.id === p.id);
    if (!hit) return 'hidden';
    const original = resolved.find((r) => r.id === p.id)!;
    if (hit.color === '#a0a6ad') return 'gray';
    if (hit.color === '#d9473f') return 'red';
    return hit.materialKey === original.materialKey ? 'normal' : 'other';
  };
  return [kept, torn, fresh, earlier].map(style);
};

describe('phase filters (existing kept, existing demolished now, new now, new earlier)', () => {
  it('Complete: what stands after this phase, normally', () => {
    expect(look('complete')).toEqual(['normal', 'hidden', 'normal', 'normal']);
  });
  it('Existing + Demo: the old building, grey, with what comes down in red', () => {
    expect(look('existingDemo')).toEqual(['gray', 'red', 'hidden', 'gray']);
  });
  it('New only: this phase’s work, with earlier new work grey', () => {
    expect(look('newOnly')).toEqual(['hidden', 'hidden', 'normal', 'gray']);
  });
  it('All phases: everything, existing grey, demolished red', () => {
    expect(look('allPhases')).toEqual(['gray', 'red', 'normal', 'normal']);
  });
  it('counts what was drawn in each style', () => {
    const { counts } = phasedParts(doc, resolved, 'existingDemo');
    expect(counts).toMatchObject({ ghost: 2, demolished: 1, hidden: 1, normal: 0 });
  });
});
