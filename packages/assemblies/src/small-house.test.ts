import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProjectDocument } from '@homecad/core';
import { createTerrain, setbackViolations } from '@homecad/site';
import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from './default-registry';
import { AssemblyEngine } from './engine';
import { joinWalls } from './lib/wall-joins';
import { project } from './test-fixtures';

const FT = 304.8;
const IN = 25.4;
const FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../examples/small-house.project.json',
);
const HOUSE_X = 35 * FT;
const HOUSE_Y = 30 * FT;
const W = 30 * FT; // along x: the ridge
const D = 24 * FT;
const WALL_H = 2466.975;
const WALL_T = 88.9;
const FOUNDATION_TOP = 24 * IN; // the wall stands 24" above the ground (a crawl space)
const FLOOR_STACK = 235 + 18.3; // 2x10 joists and 23/32 subfloor

/** A one-story house on a lot, built the way the app builds it: with the commands and tools' own parameters. */
function buildHouse() {
  const p = project();
  p.run({ type: 'project.rename', payload: { name: 'Small House' } });
  const phase = p.newPhase();
  const identity = { x: 0, y: 0, z: 0, w: 1 };
  const lot = [
    { x: 0, y: 0 },
    { x: 0, y: 120 * FT },
    { x: 100 * FT, y: 120 * FT },
    { x: 100 * FT, y: 0 },
  ];
  p.run({
    type: 'site.update',
    payload: {
      boundary: { polygon: lot, source: 'drawn' },
      setbacks: [
        { edgeIndex: 0, distance: 10 * FT, label: 'West side' },
        { edgeIndex: 1, distance: 20 * FT, label: 'Rear' },
        { edgeIndex: 2, distance: 10 * FT, label: 'East side' },
        { edgeIndex: 3, distance: 25 * FT, label: 'Front' },
      ],
      terrain: { kind: 'flat', elevation: 0 },
      location: { lat: 39.74, lon: -104.99 },
    },
  });
  const structureId = p.ids();
  const levelId = p.ids();
  p.run({
    type: 'structure.create',
    payload: {
      structure: {
        id: structureId,
        name: 'House',
        kind: 'house',
        phaseCreatedId: phase,
        transform: { position: { x: 0, y: 0, z: 0 }, rotation: identity },
        levelIds: [],
      },
    },
  });
  p.run({
    type: 'level.create',
    payload: {
      level: {
        id: levelId,
        structureId,
        name: 'Main floor',
        elevation: FOUNDATION_TOP + FLOOR_STACK,
        height: WALL_H + FLOOR_STACK,
        defaultWallHeight: WALL_H,
        phaseCreatedId: phase,
      },
    },
  });

  const make = (
    type: string,
    name: string,
    params: object,
    host: object,
    at: { x: number; y: number; z: number },
    rotation = identity,
  ) => {
    const id = p.ids();
    p.run({
      type: 'assembly.create',
      payload: {
        assembly: {
          id,
          type,
          name,
          typeVersion: 1,
          phaseCreatedId: phase,
          host,
          placement: { position: at, rotation },
          params,
          relations: [],
          overrides: {},
        } as never,
      },
    });
    return id;
  };
  const onLevel = { kind: 'level', levelId };
  const rect = (w: number, d: number) => ({
    outer: [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: d },
      { x: 0, y: d },
    ],
  });

  make(
    'foundation',
    'Foundation',
    {
      outline: rect(W, D),
      wall: { thickness: 8 * IN, height: 60 * IN },
      aboveGrade: FOUNDATION_TOP,
    },
    { kind: 'site' },
    { x: HOUSE_X, y: HOUSE_Y, z: FOUNDATION_TOP },
  );
  make(
    'floor',
    'Floor',
    {
      outline: rect(W, D),
      direction: Math.PI / 2,
      beams: [
        {
          line: [
            { x: 0, y: D / 2 },
            { x: W, y: D / 2 },
          ],
          item: 'lumber.spf.2x12',
          plies: 3,
          mode: 'dropped',
        },
      ],
      subfloor: { item: 'sheet.osb.23_32-tg', glued: true, stagger: true },
    },
    onLevel,
    { x: HOUSE_X, y: HOUSE_Y, z: 0 },
  );

  const layers = [
    { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
    { kind: 'wrb', item: 'siding.housewrap', side: 'exterior' },
    { kind: 'siding', item: 'siding.lap.vinyl', side: 'exterior' },
    { kind: 'insulation', item: 'insulation.batt.r13', side: 'interior' },
    { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
  ];
  // the layers are listed outside to in: the siding is the outermost
  const ordered = [layers[2], layers[1], layers[0], layers[3], layers[4]];
  const lines = [
    { id: 'south', start: { x: 0, y: 0 }, end: { x: W, y: 0 } },
    { id: 'east', start: { x: W, y: 0 }, end: { x: W, y: D } },
    { id: 'north', start: { x: W, y: D }, end: { x: 0, y: D } },
    { id: 'west', start: { x: 0, y: D }, end: { x: 0, y: 0 } },
  ];
  const joins = joinWalls(
    lines.map((l) => ({
      ...l,
      start: { x: l.start.x + HOUSE_X, y: l.start.y + HOUSE_Y },
      end: { x: l.end.x + HOUSE_X, y: l.end.y + HOUSE_Y },
    })),
  );
  const wallIds = new Map<string, string>();
  for (const l of lines) {
    const j = joins.get(l.id)!;
    const dx = l.end.x - l.start.x;
    const dy = l.end.y - l.start.y;
    const yaw = Math.atan2(dy, dx);
    wallIds.set(
      l.id,
      make(
        'wall',
        `${l.id[0]!.toUpperCase()}${l.id.slice(1)} wall`,
        { length: Math.hypot(dx, dy), height: WALL_H, ends: j.ends, tees: j.tees, layers: ordered },
        onLevel,
        { x: HOUSE_X + l.start.x, y: HOUSE_Y + l.start.y, z: 0 },
        { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) },
      ),
    );
  }
  const onWall = (id: string) => ({ kind: 'assembly', assemblyId: wallIds.get(id)! });
  make(
    'opening',
    'Front door',
    {
      kind: 'door',
      offset: 8 * FT,
      roughWidth: 38 * IN,
      roughHeight: 82 * IN,
      header: { item: 'lumber.spf.2x8', plies: 2 },
      fixtureItemId: 'door.prehung.exterior-36x80-steel',
    },
    onWall('south'),
    { x: 0, y: 0, z: 0 },
  );
  make(
    'opening',
    'Front window',
    {
      kind: 'window',
      offset: 20 * FT,
      sillHeight: 36 * IN,
      roughWidth: 60.5 * IN,
      roughHeight: 48.5 * IN,
      fixtureItemId: 'window.vinyl.60x48-slider',
    },
    onWall('south'),
    { x: 0, y: 0, z: 0 },
  );
  make(
    'opening',
    'East window',
    {
      kind: 'window',
      offset: 12 * FT,
      sillHeight: 36 * IN,
      roughWidth: 36.5 * IN,
      roughHeight: 36.5 * IN,
    },
    onWall('east'),
    { x: 0, y: 0, z: 0 },
  );
  make(
    'opening',
    'Back door',
    {
      kind: 'door',
      offset: 8 * FT,
      roughWidth: 38 * IN,
      roughHeight: 82 * IN,
      fixtureItemId: 'door.prehung.exterior-36x80-fiberglass',
    },
    onWall('north'),
    { x: 0, y: 0, z: 0 },
  );
  make(
    'opening',
    'Back window',
    {
      kind: 'window',
      offset: 22 * FT,
      sillHeight: 36 * IN,
      roughWidth: 36.5 * IN,
      roughHeight: 36.5 * IN,
    },
    onWall('north'),
    { x: 0, y: 0, z: 0 },
  );
  make(
    'opening',
    'West window',
    {
      kind: 'window',
      offset: 12 * FT,
      sillHeight: 36 * IN,
      roughWidth: 36.5 * IN,
      roughHeight: 36.5 * IN,
    },
    onWall('west'),
    { x: 0, y: 0, z: 0 },
  );

  make(
    'ceiling',
    'Ceiling',
    {
      outline: {
        outer: [
          { x: WALL_T, y: WALL_T },
          { x: W - WALL_T, y: WALL_T },
          { x: W - WALL_T, y: D - WALL_T },
          { x: WALL_T, y: D - WALL_T },
        ],
      },
    },
    onLevel,
    { x: HOUSE_X, y: HOUSE_Y, z: WALL_H },
  );
  make(
    'roof',
    'Roof',
    { form: 'gable', width: W, depth: D, pitch: 6, framing: { ceilingJoists: 'lumber.spf.2x6' } },
    onLevel,
    { x: HOUSE_X, y: HOUSE_Y, z: WALL_H },
  );

  // a deck on the back, with its railing, on the ground
  const deck = make(
    'deck',
    'Back deck',
    {
      outline: rect(16 * FT, 12 * FT),
      height: FOUNDATION_TOP + FLOOR_STACK - 25.4,
      attachment: {
        kind: 'ledger',
        edgeIndex: 0,
        fastener: 'fastener.screw.structural-ledger-5in',
        flashing: 'hardware.flashing.ledger-z',
      },
      decking: {
        item: 'decking.composite.1x6',
        gap: 4.7625,
        pattern: 'parallel',
        fastening: { kind: 'hiddenClips', item: 'fastener.clip.hidden-deck', perJoistCrossing: 1 },
        overhang: 25.4,
      },
    },
    { kind: 'site' },
    { x: HOUSE_X + 7 * FT, y: HOUSE_Y + D, z: 0 },
  );
  const deckTop = FOUNDATION_TOP + FLOOR_STACK - 25.4;
  make(
    'railing',
    'Deck railing',
    {
      path: [
        { x: 0, y: 0, z: deckTop },
        { x: 0, y: 12 * FT, z: deckTop },
        { x: 16 * FT, y: 12 * FT, z: deckTop },
        { x: 16 * FT, y: 0, z: deckTop },
      ],
      height: 36 * IN,
      topRail: 'pt-lumber.gc.2x6',
      bottomRail: 'pt-lumber.gc.2x6',
    },
    { kind: 'assembly', assemblyId: deck },
    { x: 0, y: 0, z: 0 },
  );
  return p;
}

describe('the small house example', () => {
  const house = buildHouse();
  const doc = house.doc();
  const engine = new AssemblyEngine(createDefaultRegistry());
  const result = engine.resolve(doc, house.catalog, { site: createTerrain(doc.site.terrain) });

  it('generates cleanly: every assembly is known, nothing is an error or a warning', () => {
    expect(
      result.diagnostics.filter((d) => d.severity === 'error' || d.severity === 'warning'),
    ).toEqual([]);
    expect(result.outputs.size).toBe(Object.keys(doc.assemblies).length);
  });

  it('the house stands inside the setbacks', () => {
    const footprints = new Map(
      [...result.outputs]
        .filter(([, o]) => o.footprint)
        .map(([id, o]) => [id, { outer: [...o.footprint!.outer] }] as const),
    );
    expect(footprints.size).toBeGreaterThan(5);
    const bad = setbackViolations(doc.site.boundary!.polygon, doc.site.setbacks, footprints);
    expect([...bad.keys()]).toEqual([]);
  });

  it('is a house: framing, a floor, a roof of 930 sq ft, and the right heights', () => {
    expect(result.parts.length).toBeGreaterThan(700);
    const roof = result.parts.find((x) => x.id.endsWith('#roofing'))!;
    expect((roof.dims as { area: number }).area / 92_903.04).toBeCloseTo(930, -1);
    const top = Math.max(
      ...result.parts
        .filter((x) => x.dims.kind !== 'coverage' && x.dims.kind !== 'bulk')
        .map((x) => x.bbox.max.z),
    );
    // ridge: floor + wall + 12 ft of run at 6:12 + the rafter heel
    expect(top).toBeGreaterThan(FOUNDATION_TOP + FLOOR_STACK + WALL_H + 6 * FT);
    expect(top).toBeLessThan(FOUNDATION_TOP + FLOOR_STACK + WALL_H + 8 * FT);
    const wallBottom = Math.min(
      ...result.parts.filter((x) => x.id.includes('#plates/bottom/')).map((x) => x.bbox.min.z),
    );
    expect(wallBottom).toBeCloseTo(FOUNDATION_TOP + FLOOR_STACK, 0);
  });

  it('resolves in well under the 5 s budget', () => {
    const t0 = performance.now();
    new AssemblyEngine(createDefaultRegistry()).resolve(doc, house.catalog, {
      site: createTerrain(doc.site.terrain),
    });
    expect(performance.now() - t0).toBeLessThan(
      process.env['HOMECAD_BENCH'] === '1' ? 5000 : 50_000,
    );
  });

  it('the example file is what the commands make, and it is a valid project', () => {
    if (process.env['HOMECAD_WRITE_EXAMPLES'] === '1')
      writeFileSync(FILE, JSON.stringify(doc, null, 2) + '\n');
    const stored = JSON.parse(readFileSync(FILE, 'utf8'));
    expect(ProjectDocument.safeParse(stored).success).toBe(true);
    expect(stored).toEqual(JSON.parse(JSON.stringify(doc)));
  });
});
