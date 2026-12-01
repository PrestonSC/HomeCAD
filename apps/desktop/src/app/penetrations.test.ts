import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { resolverForProject } from '@homecad/catalog';
import { describe, expect, it } from 'vitest';
import { createBuilder, ft } from '../tools/project-builder';
import { penetrationProblems } from './penetrations';

/** A 16 × 12 ft floor of the given joists, with one pipe run crossing them (across the joists, in the joist depth). */
function scene(
  joistItem: string,
  run: { system: string; size: string; z: number } | { cable: true; z: number },
) {
  const b = createBuilder();
  const f = b.draw(
    'floor',
    [
      [0, 0],
      [ft(16), ft(12)],
    ],
    { name: 'Floor', params: { joistItem } },
  );
  const doc0 = b.doc();
  const joist = new AssemblyEngine(createDefaultRegistry())
    .resolve(doc0, b.h.resolver)
    .parts.find((p) => p.id.includes('#joists/'))!;
  // across the joists: perpendicular to the way they run, through the middle of one of them, at the joist's own height
  const m = joist.worldTransform;
  const z = m[14]! + run.z;
  const L = (joist.dims as { length: number }).length;
  const cx = m[12]! + (m[0]! * L) / 2;
  const cy = m[13]! + (m[1]! * L) / 2;
  const pts = [
    { x: cx + m[1]! * 700, y: cy - m[0]! * 700, z },
    { x: cx - m[1]! * 1400, y: cy + m[0]! * 1400, z },
  ];
  const params =
    'cable' in run
      ? { system: 'power', cable: 'electrical.wire.nm-b-12-2', points: pts }
      : { system: run.system, size: run.size, points: pts };
  const made = b.make('cableRun' in run || 'cable' in run ? 'cableRun' : 'pipeRun', 'Run', params);
  void f;
  void made;
  const doc = b.doc();
  const result = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolverForProject(doc));
  const r = resolverForProject(doc);
  const out = penetrationProblems(doc, result, (id) => r.get(id)).map(
    (p) => `${p.code}: ${p.message}`,
  );
  return out;
}

describe('holes through floor framing', () => {
  it('a 2 in drain across 2x10 joists is allowed (a third of 9-1/4 is 3 in), and said to be bored', () => {
    const p = scene('lumber.spf.2x10', { system: 'drain', size: '2', z: 0 });
    expect(p.some((x) => x.startsWith('FRAMING_HOLES'))).toBe(true);
    expect(p.some((x) => x.includes('TOO_LARGE'))).toBe(false);
  });
  it('a 4 in drain across 2x10 joists is not: more than a third of the depth', () => {
    const p = scene('lumber.spf.2x10', { system: 'drain', size: '4', z: 0 });
    expect(p.some((x) => x.startsWith('FRAMING_BORE_TOO_LARGE'))).toBe(true);
  });
  it('the same 4 in drain goes through the open web of a floor truss without cutting anything', () => {
    const p = scene('engineered.floortruss.14in', { system: 'drain', size: '4', z: 0 });
    expect(p.some((x) => x.startsWith('FRAMING_TRUSS_WEB'))).toBe(true);
    expect(p.some((x) => x.includes('BORE'))).toBe(false);
  });
  it('an I-joist web takes a 2 in drain at the middle of the span but not a 3 in one, and a cable is fine in solid joists', () => {
    const small = scene('engineered.ijoist.11_875', { system: 'drain', size: '2', z: 0 });
    expect(small.some((x) => x.startsWith('FRAMING_HOLES'))).toBe(true);
    const big = scene('engineered.ijoist.11_875', { system: 'drain', size: '3', z: 0 });
    expect(big.some((x) => x.startsWith('FRAMING_BORE_TOO_LARGE'))).toBe(true);
    expect(big.some((x) => x.includes('never cut a flange'))).toBe(true);
    const cable = scene('lumber.spf.2x10', { cable: true, z: 0 });
    expect(cable.some((x) => x.includes('BORE'))).toBe(false);
  });
  it('a run above or below the joists touches nothing', () => {
    expect(scene('lumber.spf.2x10', { system: 'drain', size: '4', z: 600 })).toEqual([]);
  });
});

describe('holes through wall studs', () => {
  const along = (
    params: Record<string, unknown>,
    type: 'pipeRun' | 'cableRun',
    crossing = false,
  ) => {
    const b = createBuilder();
    b.draw(
      'wall',
      [
        [0, 0],
        [ft(10), 0],
      ],
      { name: 'Wall', finish: true },
    );
    // along the wall, in the studs; or across it, in a bay between two studs
    const points = crossing
      ? [
          { x: 2640, y: -1000, z: 1200 },
          { x: 2640, y: 1000, z: 1200 },
        ]
      : [
          { x: 300, y: 0, z: 1200 },
          { x: 2200, y: 0, z: 1200 },
        ];
    b.make(type, 'Run', { ...params, points });
    const doc = b.doc();
    const res = new AssemblyEngine(createDefaultRegistry()).resolve(doc, resolverForProject(doc));
    const r = resolverForProject(doc);
    return penetrationProblems(doc, res, (id) => r.get(id)).map((p) => p.code);
  };
  it('a 3 in drain run along a 2x4 wall would bore every stud and does not fit (R602.6); a cable or a 1/2 in pipe does', () => {
    expect(along({ system: 'drain', size: '3' }, 'pipeRun')).toContain('FRAMING_STUD_BORE');
    expect(along({ system: 'cold', size: '1/2' }, 'pipeRun')).not.toContain('FRAMING_STUD_BORE');
    expect(
      along({ system: 'power', cable: 'electrical.wire.nm-b-12-2' }, 'cableRun'),
    ).not.toContain('FRAMING_STUD_BORE');
  });
  it('a pipe that goes through the wall in a bay between studs bores nothing', () => {
    expect(along({ system: 'drain', size: '3' }, 'pipeRun', true)).toEqual([]);
  });
});

describe('runs along a wall are bored through the studs, and the holes are drawn', () => {
  it('a cable along the wall bores every stud it passes; the holes become part ops and change the part’s shape hash', async () => {
    const { analyseFraming, withHoles } = await import('./penetrations');
    const b = createBuilder();
    b.draw(
      'wall',
      [
        [0, 0],
        [ft(10), 0],
      ],
      { name: 'Wall', finish: true },
    );
    b.make('cableRun', 'Along', {
      system: 'power',
      cable: 'electrical.wire.nm-b-12-2',
      points: [
        { x: 300, y: 0, z: 1200 },
        { x: 2000, y: 0, z: 1200 },
      ],
    });
    const doc = b.doc();
    const r = resolverForProject(doc);
    const res = new AssemblyEngine(createDefaultRegistry()).resolve(doc, r);
    const { holes } = analyseFraming(doc, res, (id) => r.get(id));
    // studs at 406, 813, 1219, 1626 and 2032 (the cable ends right at it): five holes
    expect(holes.size).toBe(5);
    const [id] = [...holes.keys()];
    const op = holes.get(id!)![0]!;
    expect(op).toMatchObject({ op: 'hole', diameter: 20 });
    const cut = withHoles(res, holes);
    const before = res.parts.find((p) => p.id === id)!;
    const after = cut.parts.find((p) => p.id === id)!;
    expect(after.ops).toHaveLength(1);
    expect(after.geometryHash).not.toBe(before.geometryHash);
    // the material list is the same: same parts, same dims
    expect(cut.parts).toHaveLength(res.parts.length);
  });
});
