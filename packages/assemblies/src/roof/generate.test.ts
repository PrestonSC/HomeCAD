import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { roofDefinition } from './generate';

const FT = 304.8;
const IN = 25.4;
const SQFT = 92_903.04;
const make = (params: Record<string, unknown> = {}) => {
  const p = project([roofDefinition as never]);
  const id = p.addAssembly('roof', { width: 30 * FT, depth: 24 * FT, ...params });
  const r = p.resolve();
  const roles = r.parts.map((x) => x.id.slice(id.length + 1));
  return {
    p,
    id,
    r,
    roles,
    count: (pre: string) => roles.filter((k) => k.startsWith(pre)).length,
    find: (k: string) => r.parts.find((x) => x.id === `${id}#${k}`)!,
  };
};
const area = (r: ReturnType<typeof make>, role: string): number =>
  (r.find(role).dims as { area: number }).area;

describe("roof: a 24' × 30' 6/12 gable", () => {
  const g = make();
  const cos = Math.cos(Math.atan(0.5));

  it('golden: 24 rafters a side, a ridge, and rafters of the right length', () => {
    expect(
      g.r.diagnostics.filter((d) => d.severity === 'error' || d.severity === 'warning'),
    ).toEqual([]);
    expect(g.count('rafters/south/')).toBe(24); // 0, 16 … 352 and the end at 360"
    expect(g.count('rafters/north/')).toBe(24);
    expect(
      g.roles.filter((k) => k === 'ridge' || k.startsWith('ridge/')).length,
    ).toBeGreaterThanOrEqual(1);
    // 12' to the ridge plus the 1' overhang, over the cosine of the pitch
    const len = (g.find('rafters/south/0').dims as { length: number }).length;
    expect(len).toBeCloseTo((13 * FT) / cos, 1);
  });

  it('golden: the roof is 930 sq ft; the shingles, underlayment and sheathing all cover it', () => {
    const sq = (13 * FT * 2 * (32 * FT)) / cos / SQFT;
    expect(area(g, 'roofing') / SQFT).toBeCloseTo(sq, 1);
    expect(area(g, 'roofing') / SQFT).toBeCloseTo(930, -1);
    expect(area(g, 'underlayment')).toBe(area(g, 'roofing'));
    const sheathed = g.r.parts
      .filter((x) => x.id.includes('#sheathing/'))
      .reduce((s, x) => s + (x.dims.kind === 'sheet' ? polyArea(x.dims.outline.outer) : 0), 0);
    expect(sheathed / SQFT).toBeCloseTo(sq, 1);
  });

  it('starter along both eaves and ridge cap along the ridge (as lengths)', () => {
    expect(area(g, 'starter')).toBeCloseTo(2 * 32 * FT, 0);
    expect(area(g, 'ridgeCap')).toBeCloseTo(32 * FT, 0);
  });

  it('rafters stand on the plates: the low end is at the plate line, the ridge is highest, planes meet at the ridge', () => {
    const r = g.find('rafters/south/3');
    expect(r.bbox.max.z).toBeGreaterThan(12 * FT * 0.5);
    expect(r.bbox.max.z).toBeCloseTo(g.find('rafters/north/3').bbox.max.z, 1);
    expect(r.bbox.min.y).toBeCloseTo(-FT, -2); // the board is a few cm wide
    // the ridge board's top is at the roof plane at the ridge
    expect(g.find('ridge/0').bbox.max.z).toBeGreaterThan(r.bbox.max.z - 5);
  });

  it('drip edge and fascia along the eaves, drip edge up the rakes', () => {
    expect(g.count('dripEdge/')).toBeGreaterThan(8);
    expect(g.count('fascia/')).toBeGreaterThanOrEqual(2);
  });

  it('is deterministic with no NaN', () => {
    expect(JSON.stringify(g.p.resolve().parts)).toBe(JSON.stringify(g.r.parts));
    for (const x of g.r.parts) expect(x.worldTransform.every(Number.isFinite)).toBe(true);
  });
});

function polyArea(r: ReadonlyArray<{ x: number; y: number }>): number {
  return Math.abs(
    r.reduce(
      (s, a, i) => s + (a.x * r[(i + 1) % r.length]!.y - r[(i + 1) % r.length]!.x * a.y) / 2,
      0,
    ),
  );
}

describe('roof: shed and hip', () => {
  it('a shed roof has one plane running up the whole depth', () => {
    const s = make({ form: 'shed', depth: 12 * FT });
    expect(s.roles.some((k) => k.startsWith('rafters/main/'))).toBe(true);
    expect(s.count('rafters/south/')).toBe(0);
    expect(s.roles.filter((k) => k === 'ridge' || k.startsWith('ridge/'))).toEqual([]);
    const cos = Math.cos(Math.atan(0.5));
    expect(area(s, 'roofing') / SQFT).toBeCloseTo(
      ((12 * FT + FT) * (30 * FT + 2 * FT)) / cos / SQFT,
      1,
    );
  });

  it('a hip roof has four planes, four hips, a shorter ridge, and jack rafters that get shorter toward the corners', () => {
    const h = make({ form: 'hip' });
    expect(h.r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(h.count('hips/')).toBe(4);
    for (const side of ['south', 'north', 'east', 'west'])
      expect(h.count(`rafters/${side}/`)).toBeGreaterThan(5);
    expect((h.find('ridge').dims as { length: number }).length).toBeCloseTo(6 * FT, 0); // 30' - 24'
    const lens = [1, 2, 3, 4, 5, 6].map(
      (n) => (h.find(`rafters/south/${n}`).dims as { length: number }).length,
    );
    expect(lens[0]!).toBeLessThan(lens[3]!);
    // the surface covers about the plan area of the eaves, over the cosine
    const plan = (30 * FT + 2 * FT) * (24 * FT + 2 * FT);
    const cos = Math.cos(Math.atan(0.5));
    expect(area(h, 'roofing') / (plan / cos)).toBeGreaterThan(0.97);
    expect(area(h, 'roofing') / (plan / cos)).toBeLessThan(1.03);
  });

  it('a hip roof over a building longer across than along is refused', () => {
    expect(
      make({ form: 'hip', width: 20 * FT, depth: 30 * FT }).r.diagnostics.some(
        (d) => d.code === 'ROOF_HIP_NEEDS_LENGTH',
      ),
    ).toBe(true);
  });
});

describe('roof: options and checks', () => {
  it('ceiling joists across the plates and collar ties', () => {
    const r = make({ framing: { ceilingJoists: 'lumber.spf.2x6', collarTies: true } });
    expect(
      new Set(r.roles.filter((k) => k.startsWith('ceilingJoists/')).map((k) => k.split('/')[1]))
        .size,
    ).toBe(24);
    expect(r.count('ceilingJoists/')).toBe(48); // 24' of joist is longer than the lumber: two lapped pieces each
    expect(r.count('collars/')).toBe(12);
  });
  it('flags a low slope, and notes underlayment under 4:12', () => {
    expect(make({ pitch: 1.5 }).r.diagnostics.some((d) => d.code === 'ROOF_LOW_SLOPE')).toBe(true);
    expect(make({ pitch: 3 }).r.diagnostics.some((d) => d.code === 'ROOF_LOW_SLOPE_UNDERLAY')).toBe(
      true,
    );
  });
  it('says when a rafter is longer than the lumber', () => {
    expect(
      make({ depth: 60 * FT }).r.diagnostics.some((d) => d.code === 'ROOF_RAFTER_TOO_LONG'),
    ).toBe(true);
  });
  it('a steeper pitch gives longer rafters; massing leaves out sheets and trim', () => {
    const flat = (make({ pitch: 4 }).find('rafters/south/0').dims as { length: number }).length;
    const steep = (make({ pitch: 12 }).find('rafters/south/0').dims as { length: number }).length;
    expect(steep).toBeGreaterThan(flat);
    const p = make();
    const roles = p.p.resolve({ lod: 'massing' }).parts.map((x) => x.id);
    expect(roles.some((k) => k.includes('#sheathing/') || k.includes('#fascia/'))).toBe(false);
    expect(IN).toBeGreaterThan(0);
  });
});

describe('roof covering system (ice shield, vents, nails, flashing)', () => {
  const g = make();
  const cos = Math.cos(Math.atan(0.5));
  const rules = (role: string) =>
    (
      g.find(role) as unknown as {
        fastening?: { rules: Array<{ catalogItemId: string; value: number }> };
      }
    ).fastening?.rules ?? [];

  it('lays ice and water shield up the eaves to 24 in inside the wall', () => {
    // the eaves are 2 × 32 ft; 12 in of overhang plus 24 in is 36 in of plan, 40.2 in up the slope: two 36 in courses
    expect(area(g, 'iceShield')).toBeCloseTo(2 * 32 * FT * 2 * 914.4, -2);
    expect(g.r.diagnostics.map((d) => d.code)).toContain('ROOF_ICE_SHIELD_COURSES');
    expect((36 * IN) / cos / 914.4).toBeGreaterThan(1);
  });

  it('vents the ridge, and says so when there is not enough air', () => {
    expect(g.count('ridgeVent/')).toBeGreaterThanOrEqual(7); // a foot short at each end of 32 ft, in 4 ft pieces
    expect(g.r.diagnostics.map((d) => d.code)).not.toContain('ROOF_NEEDS_VENTILATION');
    const none = make({ ventilation: { ridgeVent: null, boxVents: 1 } });
    expect(none.r.diagnostics.map((d) => d.code)).toContain('ROOF_NEEDS_VENTILATION');
    // with no ridge vent and no number given, as many box vents as the attic needs
    const auto = make({ ventilation: { ridgeVent: null } });
    expect(auto.count('boxVent/')).toBeGreaterThanOrEqual(4);
    expect(auto.r.diagnostics.map((d) => d.code)).not.toContain('ROOF_NEEDS_VENTILATION');
  });

  it('counts roofing nails, cap nails and cement, and the flashing', () => {
    const sqft = area(g, 'roofing') / SQFT;
    expect(
      rules('roofing').find((r) => r.catalogItemId === 'fastener.nail.roofing-1_25in')!.value,
    ).toBe(Math.ceil(sqft * 2.6));
    expect(rules('underlayment')[0]!.catalogItemId).toBe('fastener.nail.cap-1in');
    const f = make({ flashing: { stepLength: 10 * FT, pipeBoots: 2 } });
    const fr = (
      f.find('roofing') as unknown as {
        fastening: { rules: Array<{ catalogItemId: string; value: number }> };
      }
    ).fastening.rules;
    expect(fr.find((r) => r.catalogItemId === 'hardware.flashing.step-4x4x8')!.value).toBe(
      Math.ceil((10 * FT) / cos / (5.625 * IN)),
    );
    expect(f.count('pipeBoot/')).toBe(2);
  });
});

describe('truss roofs', () => {
  const t = make({ framing: { system: 'trusses', trussType: 'fink' } });
  it('replaces the rafters, ridge and ceiling joists with trusses at 24 in, counted by span, with ties and bracing', () => {
    expect(t.count('rafters/')).toBe(0);
    expect(t.roles.filter((k) => k === 'ridge' || k.startsWith('ridge/'))).toHaveLength(0);
    // 30 ft long at 24 in: 16 trusses
    const trusses = t.roles.filter((k) => /^truss\/\d+$/.test(k));
    expect(trusses).toHaveLength(16);
    const first = t.find('truss/0');
    expect((first.dims as { length: number }).length).toBeCloseTo(24 * FT, 3); // the span
    expect(first.catalogItemId).toBe('engineered.truss.roof-fink');
    const rules = (
      first as unknown as { fastening: { rules: Array<{ catalogItemId: string; value: number }> } }
    ).fastening.rules;
    expect(rules[0]).toMatchObject({ catalogItemId: 'hardware.hurricane-tie', value: 2 });
    expect(t.count('bracing/')).toBe(2);
    // the members are drawn: two chords and four webs make 7 or so pieces each
    expect(t.roles.filter((k) => k.startsWith('display/0/')).length).toBeGreaterThanOrEqual(6);
  });
  it('the sheathing and shingles still cover the roof, and the truss type can change', () => {
    expect(area(t, 'roofing') / SQFT).toBeCloseTo(930, -1);
    expect(
      make({ framing: { system: 'trusses', trussType: 'scissor' } }).find('truss/0').catalogItemId,
    ).toBe('engineered.truss.roof-scissor');
    // a shed roof always takes mono trusses; a hip roof keeps its rafters and says so
    expect(
      make({ form: 'shed', framing: { system: 'trusses' } }).find('truss/0').catalogItemId,
    ).toBe('engineered.truss.roof-mono');
    const hip = make({ form: 'hip', framing: { system: 'trusses' } });
    expect(hip.r.diagnostics.map((d) => d.code)).toContain('ROOF_TRUSS_HIP');
    expect(hip.count('rafters/')).toBeGreaterThan(10);
  });
  it('warns about a king post that is too wide, and says trusses are engineered', () => {
    const k = make({ framing: { system: 'trusses', trussType: 'king' } });
    expect(k.r.diagnostics.map((d) => d.code)).toEqual(
      expect.arrayContaining(['TRUSS_KING_TOO_WIDE', 'TRUSS_ENGINEERED']),
    );
  });
});

describe('gable ends', () => {
  it('fills each gable end with studs at 16 in and sheathing over them, and can be turned off', () => {
    const g = make();
    // 24 ft across at 16 in: 19 studs, the short ones near the eaves dropped
    expect(g.count('gableStuds/w/')).toBeGreaterThan(14);
    expect(g.count('gableStuds/e/')).toBe(g.count('gableStuds/w/'));
    // a triangle 24 ft wide and 6 ft high is 72 sq ft: three or four sheets each end
    expect(g.count('gableSheathing/w/')).toBeGreaterThanOrEqual(3);
    expect(g.count('gableSheathing/w/')).toBeLessThanOrEqual(6);
    expect(make({ gableEnds: false }).count('gableStuds/')).toBe(0);
    expect(make({ form: 'shed' }).count('gableStuds/')).toBe(0);
  });
});
