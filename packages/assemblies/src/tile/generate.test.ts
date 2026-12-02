import { describe, expect, it } from 'vitest';
import { floorDefinition } from '../floor/generate';
import { project } from '../test-fixtures';
import { wallDefinition } from '../wall/generate';
import { tileDefinition } from './generate';

const FT = 304.8;
const IN = 25.4;
const sq = (w: number, h: number) => ({
  outer: [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ],
});

function bathroom(tileParams: Record<string, unknown> = {}, w = 5 * FT, h = 8 * FT) {
  const p = project([floorDefinition as never, tileDefinition as never]);
  const floor = p.addAssembly('floor', { outline: sq(w, h) });
  const id = p.addAssembly('tile', { surfaces: [`${floor}#top`], ...tileParams });
  const r = p.resolve();
  const mine = r.parts.filter((x) => x.assemblyId === id);
  const roles = mine.map((x) => x.id.slice(id.length + 1));
  return {
    r,
    mine,
    roles,
    diag: r.diagnostics.filter((d) => d.severity === 'error'),
    count: (re: RegExp) => roles.filter((k) => re.test(k)).length,
    find: (k: string) => r.parts.find((x) => x.id === `${id}#${k}`)!,
  };
}
const mm3 = (x: { dims: { kind: string; volume?: { mode: string; mm3?: number } } }) =>
  x.dims.kind === 'bulk' && x.dims.volume?.mode === 'explicit' ? (x.dims.volume.mm3 ?? 0) : 0;

describe('5 ft × 8 ft bathroom floor, 12" porcelain, stacked, 1/8" joints', () => {
  const m = bathroom();
  it('has 40 whole tiles and 14 cut ones along the far edges', () => {
    // 5 whole across (5 × 301.6 mm) with a 16 mm strip left of 1524, and 8 whole rows with a 25 mm strip
    expect(m.count(/^tile\//)).toBe(40);
    expect(m.count(/^cut\//)).toBe(14);
  });
  it('lays them flat on the floor, within the room', () => {
    for (const t of m.mine.filter((x) => x.id.includes('#tile/'))) {
      expect(t.bbox.min.x).toBeGreaterThanOrEqual(-0.01);
      expect(t.bbox.max.x).toBeLessThanOrEqual(5 * FT + 0.01);
      expect(t.bbox.min.z).toBeCloseTo(0, 3);
      expect(t.bbox.max.z).toBeCloseTo(9.525, 3);
    }
  });
  it('thinset under and grout between', () => {
    // a 12 in tile takes a 1/4 x 3/8 trowel: a 50 lb bag (15.57 million mm³) covers 80 sq ft
    expect(mm3(m.find('thinset'))).toBeCloseTo(((5 * 8) / 80) * 15_574_265.6256, -3);
    const grout = mm3(m.find('grout'));
    // the joints and the cut strips' kerf: a few percent of the area, as deep as a tile
    expect(grout).toBeGreaterThan(0);
    expect(grout).toBeLessThan(5 * FT * 8 * FT * 9.525 * 0.05);
  });
  it('is deterministic', () => {
    expect(bathroom().mine.map((x) => [x.id.slice(-10), x.dims])).toEqual(
      m.mine.map((x) => [x.id.slice(-10), x.dims]),
    );
  });
});

describe('patterns, backer and a wall', () => {
  it('a running bond uses a different layout and still covers the floor', () => {
    const m = bathroom({ pattern: 'runningBond' });
    expect(m.count(/^tile\//) + m.count(/^cut\//)).toBeGreaterThan(40);
  });
  it('a backer is cement board, sheets behind the tile', () => {
    const m = bathroom({ backerItem: 'sheet.cementboard.1_2' });
    expect(m.count(/^backer\//)).toBeGreaterThanOrEqual(4);
    const sheet = m.mine.find((x) => x.id.includes('#backer/'))!;
    expect(sheet.bbox.max.z).toBeLessThanOrEqual(0.01);
  });
  it('tiles a wall’s interior face, facing into the room', () => {
    const p = project([wallDefinition as never, tileDefinition as never]);
    const wall = p.addAssembly('wall', {
      length: 5 * FT,
      height: 6 * FT,
      layers: [{ kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' }],
    });
    const id = p.addAssembly('tile', { surfaces: [`${wall}#interior`] });
    const r = p.resolve();
    const tiles = r.parts.filter((x) => x.assemblyId === id && x.id.includes('#tile/'));
    expect(tiles.length).toBeGreaterThanOrEqual(30);
    const face = 1.75 * IN + 12.7;
    for (const t of tiles.slice(0, 20)) {
      expect(t.bbox.min.y).toBeCloseTo(face, 1);
      expect(t.bbox.max.y).toBeCloseTo(face + 9.525, 1);
      expect(t.bbox.min.z).toBeGreaterThanOrEqual(-0.01);
      expect(t.bbox.max.z).toBeLessThanOrEqual(6 * FT + 0.01);
    }
  });
  it('an item that is not a tile is an error, and a missing surface a warning', () => {
    const p = project([floorDefinition as never, tileDefinition as never]);
    p.addAssembly('tile', { surfaces: ['nothing#top'], tileItem: 'lumber.spf.2x4' });
    const codes = p.resolve().diagnostics.map((d) => d.code);
    expect(codes).toContain('TILE_NO_ITEM');
    expect(codes).toContain('FINISH_SURFACE_MISSING');
  });
});

describe('tile system: barrier, thinset by trowel, spacers, caulk, backer fixings', () => {
  const sys = (params: Record<string, unknown>) => {
    const p = project([floorDefinition as never, tileDefinition as never]);
    const floor = p.addAssembly('floor', {
      outline: {
        outer: [
          { x: 0, y: 0 },
          { x: 5 * FT, y: 0 },
          { x: 5 * FT, y: 8 * FT },
          { x: 0, y: 8 * FT },
        ],
      },
    });
    const id = p.addAssembly('tile', { surfaces: [`${floor}#top`], ...params });
    const r = p.resolve();
    const mine = r.parts.filter((x) => x.assemblyId === id);
    return {
      mine,
      codes: r.diagnostics.map((d) => d.code),
      find: (k: string) => mine.find((x) => x.id.endsWith(`#${k}`)),
      rules: (k: string) =>
        (
          mine.find((x) => x.id.endsWith(`#${k}`)) as unknown as {
            fastening?: { rules: Array<{ catalogItemId: string; value: number }> };
          }
        )?.fastening?.rules ?? [],
    };
  };
  it('puts an uncoupling membrane under the tile and thinset on both sides of it', () => {
    const none = sys({});
    const barrier = sys({ membrane: 'tile.membrane.uncoupling' });
    expect(barrier.find('membrane')).toBeDefined();
    expect(none.find('membrane')).toBeUndefined();
    expect(mm3(barrier.find('thinset')!)).toBeCloseTo(2 * mm3(none.find('thinset')!), -3);
  });
  it('picks the trowel by tile size: large format takes more thinset, and clips', () => {
    const small = sys({ tileItem: 'tile.12x12-porcelain' });
    const large = sys({ tileItem: 'tile.porcelain.24x48' });
    const perSqFt = (m: ReturnType<typeof sys>) => mm3(m.find('thinset')!) / (5 * 8);
    expect(perSqFt(large)).toBeGreaterThan(perSqFt(small) * 2);
    expect(large.rules('thinset').map((r) => r.catalogItemId)).toContain('tile.leveling-clips');
    expect(small.rules('thinset').map((r) => r.catalogItemId)).not.toContain('tile.leveling-clips');
  });
  it('counts spacers for the joint, caulk and backer rod round the edge, and screws and tape for backer board', () => {
    const m = sys({ joint: 3.175, backerItem: 'sheet.cementboard.1_2' });
    const ids = m.rules('thinset').map((r) => r.catalogItemId);
    expect(ids).toEqual(
      expect.arrayContaining(['tile.spacer.1_8', 'tile.caulk.silicone', 'tile.backer-rod']),
    );
    const edge = 2 * (5 + 8) * FT;
    expect(
      m.rules('thinset').find((r) => r.catalogItemId === 'tile.caulk.silicone')!.value,
    ).toBeCloseTo(edge / 7620, 3);
    const backer = m.mine.find((x) => x.id.includes('#backer/'))! as unknown as {
      fastening?: { rules: Array<{ catalogItemId: string }> };
    };
    expect(backer.fastening?.rules.map((r) => r.catalogItemId)).toEqual([
      'fastener.screw.cement-board-1_25in',
      'tile.mesh-tape',
    ]);
  });
  it('warns when the grout does not suit the joint', () => {
    expect(sys({ joint: 1.6, groutItem: 'tile.grout.sanded' }).codes).toContain(
      'TILE_GROUT_SANDED_NARROW',
    );
    expect(sys({ joint: 9.5, groutItem: 'tile.grout.unsanded' }).codes).toContain(
      'TILE_GROUT_UNSANDED_WIDE',
    );
    expect(sys({ joint: 3.175, groutItem: 'tile.grout.sanded' }).codes).not.toContain(
      'TILE_GROUT_SANDED_NARROW',
    );
  });
});

describe('large and small tile, 1 inch to 4 feet', () => {
  it('a 4 ft x 4 ft slab tile covers a 12 ft x 12 ft floor in 9 pieces (whole and cut) with a small joint', () => {
    const m = bathroom({ tileItem: 'tile.porcelain.48x48', joint: 2 }, 12 * FT, 12 * FT);
    expect(m.count(/^tile\//) + m.count(/^cut\//)).toBe(9);
    expect(m.diag).toEqual([]);
    const t = m.mine.find((x) => x.id.includes('#tile/'))!;
    expect(t.bbox.max.x - t.bbox.min.x).toBeCloseTo(48 * IN, 0);
  });
  it('1 inch mosaic sheets and 3 inch tile lay without trouble', () => {
    for (const tileItem of [
      'tile.mosaic.1x1-porcelain',
      'tile.ceramic.3x3-wall',
      'tile.porcelain.36x48',
    ]) {
      const m = bathroom({ tileItem }, 6 * FT, 6 * FT);
      expect(m.diag, tileItem).toEqual([]);
      expect(m.count(/^tile\//), tileItem).toBeGreaterThan(0);
    }
  });
});
