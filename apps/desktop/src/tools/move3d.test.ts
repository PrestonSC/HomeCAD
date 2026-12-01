/* eslint-disable @typescript-eslint/no-explicit-any -- command payloads are read loosely in the assertions */
import {
  createEmptyProject,
  createIdGenerator,
  TRANSFORM_IDENTITY,
  type Assembly,
} from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { moveAssemblyCommand, nearestOnLine, projectOnLine } from './move3d';

const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.4 });
const base = createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00Z' });
const asm = (a: Partial<Assembly> & { type: string }): Assembly =>
  ({
    id: ids(),
    name: a.type,
    typeVersion: 1,
    phaseCreatedId: base.phases[0]!.id,
    host: { kind: 'site' },
    placement: TRANSFORM_IDENTITY,
    params: {},
    relations: [],
    overrides: {},
    ...a,
  }) as Assembly;

describe('moving along an axis in 3D', () => {
  it('finds the point on a vertical line nearest a ray that looks at it from the side', () => {
    // a ray from the south looking north, at height 1500: the nearest point on the line up from (0,0,0) is z = 1500
    const p = nearestOnLine(
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 1 },
      { origin: { x: 0, y: -5000, z: 1500 }, direction: { x: 0, y: 1, z: 0 } },
    )!;
    expect(p.x).toBeCloseTo(0);
    expect(p.z).toBeCloseTo(1500);
  });
  it('works with a ray that looks down at an angle, and along the x axis too', () => {
    const p = nearestOnLine(
      { x: 100, y: 200, z: 0 },
      { x: 1, y: 0, z: 0 },
      { origin: { x: 1000, y: 200, z: 3000 }, direction: { x: 0, y: 0, z: -1 } },
    )!;
    expect(p.x).toBeCloseTo(1000);
    expect(p.y).toBeCloseTo(200);
  });
  it('has no answer for a ray parallel to the line', () => {
    expect(
      nearestOnLine(
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        { origin: { x: 0, y: 5, z: 5 }, direction: { x: 1, y: 0, z: 0 } },
      ),
    ).toBeNull();
  });
  it('projects a point onto a line', () => {
    expect(projectOnLine({ x: 1, y: 1, z: 1 }, { x: 0, y: 0, z: 1 }, { x: 9, y: 9, z: 5 })).toEqual(
      { x: 1, y: 1, z: 5 },
    );
  });
});

describe('moving an assembly', () => {
  it('a wall on the site changes its placement, in all three directions', () => {
    const wall = asm({
      type: 'wall',
      placement: { position: { x: 100, y: 200, z: 0 }, rotation: TRANSFORM_IDENTITY.rotation },
    });
    const doc = { ...base, assemblies: { [wall.id]: wall } };
    const c = moveAssemblyCommand(doc, wall, { x: 10, y: -20, z: 300 })!;
    expect(c).toMatchObject({ type: 'assembly.place', payload: { id: wall.id } });
    expect((c.payload as any).placement.position).toEqual({ x: 110, y: 180, z: 300 });
  });
  it('a box on a wall slides along it and up it, and drops the stud it was against', () => {
    const wall = asm({ type: 'wall', params: { length: 4000 } });
    const box = asm({
      type: 'wallBox',
      host: { kind: 'assembly', assemblyId: wall.id },
      params: { offset: 800, height: 400, studSide: 'right' },
    });
    const doc = { ...base, assemblies: { [wall.id]: wall, [box.id]: box } };
    const c = moveAssemblyCommand(doc, box, { x: 200, y: 50, z: 600 })!;
    expect(c).toMatchObject({ type: 'assembly.updateParams' });
    expect((c.payload as any).patch).toEqual({ offset: 1000, height: 1000, studSide: 'none' });
  });
  it('an opening on a rotated wall moves along the wall, not along the world x axis', () => {
    const q = Math.SQRT1_2;
    // the wall runs north (turned 90 degrees about z)
    const wall = asm({
      type: 'wall',
      params: { length: 4000 },
      placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: q, w: q } },
    });
    const op = asm({
      type: 'opening',
      host: { kind: 'assembly', assemblyId: wall.id },
      params: { offset: 1000, sillHeight: 0 },
    });
    const doc = { ...base, assemblies: { [wall.id]: wall, [op.id]: op } };
    const c = moveAssemblyCommand(doc, op, { x: 0, y: 500, z: 0 })!;
    expect((c.payload as any).patch.offset).toBeCloseTo(1500);
    // moving it sideways in the world (across the wall) does nothing to its offset
    const across = moveAssemblyCommand(doc, op, { x: 500, y: 0, z: 0 })!;
    expect((across.payload as any).patch.offset).toBeCloseTo(1000);
    // and it cannot go below the floor
    const down = moveAssemblyCommand(doc, op, { x: 0, y: 0, z: -900 })!;
    expect((down.payload as any).patch.sillHeight).toBe(0);
  });
});
