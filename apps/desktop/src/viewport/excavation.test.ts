import {
  builtinCommands,
  CommandBus,
  createEmptyProject,
  createIdGenerator,
  DocumentStore,
  TRANSFORM_IDENTITY,
  type Command,
} from '@homecad/core';
import { createTerrain } from '@homecad/site';
import { describe, expect, it } from 'vitest';
import { cutTerrain, excavationsOf } from './excavation';

const FT = 304.8;
const ids = createIdGenerator({ now: () => 1_764_000_000_000, random: () => 0.5 });

function house(levelElevation: number) {
  const store = new DocumentStore(
    createEmptyProject({ name: 'T', ids, now: '2026-11-30T00:00:00Z' }),
  );
  const bus = new CommandBus(store).registerAll(builtinCommands);
  const run = (c: Command) => {
    const r = bus.dispatch(c);
    if (!r.ok) throw new Error(r.error.message);
  };
  const phase = store.getDoc().settings.currentPhaseId;
  const structure = ids();
  run({
    type: 'structure.create',
    payload: {
      structure: {
        id: structure,
        name: 'H',
        kind: 'house',
        phaseCreatedId: phase,
        transform: TRANSFORM_IDENTITY,
        levelIds: [],
      },
    },
  } as Command);
  const level = ids();
  run({
    type: 'level.create',
    payload: {
      level: {
        id: level,
        name: 'Basement',
        structureId: structure,
        phaseCreatedId: phase,
        elevation: levelElevation,
        height: 2400,
      },
    },
  } as Command);
  run({
    type: 'assembly.create',
    payload: {
      assembly: {
        id: ids(),
        type: 'floor',
        name: 'Basement floor',
        typeVersion: 1,
        phaseCreatedId: phase,
        host: { kind: 'level', levelId: level },
        placement: { ...TRANSFORM_IDENTITY, position: { x: 10 * FT, y: 10 * FT, z: 0 } },
        params: {
          outline: {
            outer: [
              { x: 0, y: 0 },
              { x: 30 * FT, y: 0 },
              { x: 30 * FT, y: 20 * FT },
              { x: 0, y: 20 * FT },
            ],
          },
        },
        relations: [],
        overrides: {},
      },
    },
  } as Command);
  return store.getDoc();
}

/** Ground that rises 1 m for every 10 m going north, starting 1 m above the origin. */
const slope = createTerrain({
  kind: 'plane',
  origin: { x: 0, y: 0, z: 1000 },
  slopeX: 0,
  slopeY: 0.1,
} as never);

describe('excavations', () => {
  it('a floor well below the ground is dug out, with the earth counted', () => {
    const dig = excavationsOf(house(-2400), slope);
    expect(dig).toHaveLength(1);
    // the ground is about 1.0 + 0.1 × 6 m above the floor's centre: roughly 4 m of cut over 30 × 20 ft
    expect(dig[0]!.depth).toBeGreaterThan(3500);
    expect(dig[0]!.volume).toBeGreaterThan(20 * FT * 30 * FT * 3500 * 0.9);
  });
  it('a floor at the ground is not an excavation', () => {
    expect(excavationsOf(house(1700), slope)).toEqual([]);
  });
  it('the terrain has no surface inside the hole', () => {
    const dig = excavationsOf(house(-2400), slope);
    const cut = cutTerrain(
      slope.mesh({ x0: 0, y0: 0, x1: 20_000, y1: 15_000 }),
      [dig[0]!.outline],
      slope,
    );
    // no triangle's middle lies over the floor
    const P = cut.positions;
    let inside = 0;
    for (let i = 0; i < cut.indices.length; i += 3) {
      const cx =
        (P[cut.indices[i]! * 3]! + P[cut.indices[i + 1]! * 3]! + P[cut.indices[i + 2]! * 3]!) / 3;
      const cy =
        (P[cut.indices[i]! * 3 + 1]! +
          P[cut.indices[i + 1]! * 3 + 1]! +
          P[cut.indices[i + 2]! * 3 + 1]!) /
        3;
      if (cx > 10 * FT + 100 && cx < 40 * FT - 100 && cy > 10 * FT + 100 && cy < 30 * FT - 100)
        inside++;
    }
    expect(inside).toBe(0);
    expect(cut.indices.length).toBeGreaterThan(0);
  });
});
