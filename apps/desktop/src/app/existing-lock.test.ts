import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type Assembly,
  type Command,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { existingLock } from './existing-lock';

const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 });
const base = createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00Z' });
const existing = base.phases.find((p) => p.kind === 'existing')!.id;
const nw = base.phases.find((p) => p.kind === 'new')!.id;
const wall = {
  id: ids(),
  type: 'wall',
  name: 'Kitchen wall',
  typeVersion: 1,
  phaseCreatedId: existing,
  host: { kind: 'site' },
  placement: TRANSFORM_IDENTITY,
  params: {},
  relations: [],
  overrides: {},
} as Assembly;
const fresh = { ...wall, id: ids(), name: 'New wall', phaseCreatedId: nw } as Assembly;
const doc = (current: string) => ({
  ...base,
  assemblies: { [wall.id]: wall, [fresh.id]: fresh },
  settings: { ...base.settings, currentPhaseId: current },
});
const move = (id: string): Command => ({
  type: 'assembly.place',
  payload: { id, placement: TRANSFORM_IDENTITY },
});

describe('existingLock', () => {
  it('refuses to edit existing construction while working in a new phase, and says why', () => {
    expect(existingLock(move(wall.id), doc(nw), false)).toMatch(
      /existing construction.*Edit existing/,
    );
    expect(existingLock(move(wall.id), doc(nw), false)).toContain('Kitchen wall');
  });
  it('lets new construction be edited', () => {
    expect(existingLock(move(fresh.id), doc(nw), false)).toBeNull();
  });
  it('lets everything through when working in Existing, or when asked', () => {
    expect(existingLock(move(wall.id), doc(existing), false)).toBeNull();
    expect(existingLock(move(wall.id), doc(nw), true)).toBeNull();
  });
  it('always allows demolishing and option changes, and creating', () => {
    expect(
      existingLock(
        {
          type: 'entity.demolish',
          payload: { target: { kind: 'assembly', id: wall.id }, phaseId: nw },
        },
        doc(nw),
        false,
      ),
    ).toBeNull();
    expect(
      existingLock(
        { type: 'option.select', payload: { setId: 'x', optionId: 'y' } },
        doc(nw),
        false,
      ),
    ).toBeNull();
    expect(
      existingLock({ type: 'assembly.create', payload: { assembly: wall } }, doc(nw), false),
    ).toBeNull();
  });
});
