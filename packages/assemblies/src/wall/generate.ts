import type { Diagnostic, FasteningSpec, PartDims } from '@homecad/core';
import { difference, polygonArea, type Polygon } from '@homecad/geometry';
import { z } from 'zod';
import { fillSheets } from '../lib/fill';
import { placeLinear } from '../lib/layout';
import { longestStock, profileSize, splitAtSupports } from '../lib/stock';
import { OpeningParams } from '../opening/generate';
import type {
  AssemblyDefinition,
  GeneratedPart,
  GeneratedSurface,
  GenContext,
  GenResult,
} from '../types';

const STUD_T = 38.1;
const RX = Math.SQRT1_2;
/** A turn of +90° about x: a sheet's own x, y and thickness become the wall's x, up and (toward the exterior) -y. */
const STAND_UP = { x: RX, y: 0, z: 0, w: RX };

const End = z.object({
  kind: z.enum(['free', 'through', 'butt']).default('free'),
  style: z.enum(['three-stud', 'california', 'ladder']).default('three-stud'),
});

const Layer = z.object({
  kind: z.enum(['sheathing', 'drywall', 'insulation', 'wrb', 'siding']),
  item: z.string(),
  side: z.enum(['exterior', 'interior']),
  orientation: z.enum(['vertical', 'horizontal']).default('vertical'),
  stagger: z.boolean().default(false),
});

/**
 * A stud-framed wall along +x from x = 0 (its centre line), `length` long; the interior is +y, the exterior -y, z up from the wall's
 * base. Place it with the assembly's placement (position and turn). `ends` say how it meets its neighbours: `through` runs past the
 * corner to cover it, `butt` stops at the face of the through wall.
 */
export const WallParams = z.object({
  length: z.number().positive().default(3657.6),
  /** Floor to the top of the top plate. */
  height: z.number().positive().default(2466.975),
  baseOffset: z.number().default(0),
  studItem: z.string().default('lumber.spf.2x4'),
  spacing: z.number().positive().default(406.4),
  layoutFrom: z.enum(['start', 'end']).default('start'),
  plates: z
    .object({
      bottomItem: z.string().optional(),
      top: z.union([z.literal(1), z.literal(2)]).default(2),
    })
    .default({ top: 2 }),
  ends: z.object({ start: End, end: End }).default({
    start: { kind: 'free', style: 'three-stud' },
    end: { kind: 'free', style: 'three-stud' },
  }),
  /** Other walls that end on this one, at a distance along it: extra studs to nail their ends to. */
  tees: z.array(z.object({ at: z.number() })).default([]),
  layers: z.array(Layer).default([]),
  /** Tape, joint compound and corner bead for the drywall layers: off until asked for. */
  drywallFinish: z
    .object({
      tape: z.string().nullable().default('drywall.tape.paper-250'),
      compound: z.string().nullable().default('drywall.compound.all-purpose'),
      cornerBead: z.string().nullable().default('drywall.cornerbead.metal-8ft'),
      /** Outside corners this wall carries bead for (each as high as the wall). */
      outsideCorners: z.number().int().min(0).default(0),
    })
    .nullable()
    .default(null),
});
export type WallParams = z.infer<typeof WallParams>;

const sheetFasteners: Record<string, FasteningSpec> = {
  sheathing: {
    rules: [{ catalogItemId: 'fastener.nail.common-8d', pattern: 'perSqFt', value: 2.2 }],
  } as FasteningSpec,
  drywall: {
    rules: [{ catalogItemId: 'fastener.screw.drywall-1_25in', pattern: 'perSqFt', value: 1 }],
  } as FasteningSpec,
};

/**
 * Role keys (ADR-0004): `plates/bottom/<i>`, `plates/top/<n>/<i>`, `studs/field/<n>` (or `e<n>` counted from the end), `studs/end/<start|end>`,
 * `studs/corner/<start|end>/<k>`, `blocking/ladder/<start|end>/<k>`, `studs/tee/<n>/<k>`, `opening:<id>/king/<l|r>`,
 * `opening:<id>/jack/<l|r>`, `opening:<id>/header/<k>`, `opening:<id>/sill`, `opening:<id>/cripple/<top|bottom>/<n>`,
 * `layer:<i>/sheet/<row>/<col>[.<k>]`, `layer:<i>/area` (coverage). The grid number n is the stud's distance from the wall's start over the spacing.
 */
export function generateWall(p: WallParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const item = (id: string) => ctx.catalog.get(id);
  const [depth] = profileSize(item(p.studItem));
  const L = p.length;
  const base = p.baseOffset;
  const topN = p.plates.top;
  const zPlateTop = base + STUD_T;
  const zTopBottom = base + p.height - topN * STUD_T;
  const half = STUD_T / 2;
  const massing = ctx.lod === 'massing';
  const full = ctx.mode === 'full' && !massing;

  // plate extent: a through wall covers the corner, a butt wall stops at the face of the one it meets
  const startX =
    p.ends.start.kind === 'through' ? -depth / 2 : p.ends.start.kind === 'butt' ? depth / 2 : 0;
  const endX =
    p.ends.end.kind === 'through' ? L + depth / 2 : p.ends.end.kind === 'butt' ? L - depth / 2 : L;
  if (endX - startX < depth * 2)
    diagnostics.push({
      severity: 'error',
      code: 'WALL_TOO_SHORT',
      message: 'The wall is too short to frame',
    });

  // openings built on this wall
  interface Open {
    id: string;
    p: OpeningParams;
    xl: number;
    xr: number;
    top: number;
    bottom: number;
  }
  const opens: Open[] = [];
  for (const h of ctx.hosted) {
    if (h.type !== 'opening') continue;
    const r = OpeningParams.safeParse(h.params);
    if (!r.success) continue;
    const o = r.data;
    const xl = o.offset - o.roughWidth / 2;
    const xr = o.offset + o.roughWidth / 2;
    if (xl - 2 * STUD_T < startX - 1 || xr + 2 * STUD_T > endX + 1)
      diagnostics.push({
        severity: 'error',
        code: 'OPENING_OUTSIDE_WALL',
        message: 'An opening runs past the end of its wall',
        entityId: h.assemblyId,
      });
    opens.push({
      id: h.assemblyId,
      p: o,
      xl,
      xr,
      bottom: base + o.sillHeight,
      top: base + o.sillHeight + o.roughHeight,
    });
  }
  opens.sort((a, b) => a.xl - b.xl);
  for (let i = 1; i < opens.length; i++)
    if (opens[i]!.xl - 2 * STUD_T < opens[i - 1]!.xr + 2 * STUD_T)
      diagnostics.push({
        severity: 'error',
        code: 'OPENING_OVERLAP',
        message: 'Two openings are too close together to frame',
        entityId: opens[i]!.id,
      });
  for (const o of opens)
    if (o.top > zTopBottom - 1)
      diagnostics.push({
        severity: 'error',
        code: 'OPENING_TOO_TALL',
        message: 'An opening is taller than the wall leaves room for a header',
        entityId: o.id,
      });

  // ── studs ──
  const studXs: number[] = [];
  const stud = (roleKey: string, x: number, from: number, to: number): void => {
    if (to - from < 20) return;
    studXs.push(x);
    parts.push({
      roleKey,
      catalogItemId: p.studItem,
      transform: placeLinear({ x, y: 0, z: from }, { x, y: 0, z: to }).transform,
      dims: { kind: 'linear', length: to - from },
      layer: 'framing',
    });
  };
  const taken: number[] = [];
  const claim = (x: number): number => (taken.push(x), x);
  const endStud = (which: 'start' | 'end'): void => {
    const e = which === 'start' ? p.ends.start : p.ends.end;
    const sign = which === 'start' ? 1 : -1;
    const x0 = (which === 'start' ? startX : endX) + sign * half;
    if (e.kind === 'free') {
      stud(`studs/end/${which}`, claim(x0), zPlateTop, zTopBottom);
      return;
    }
    // a through wall has the corner's first stud; a butt wall the other two (three-stud), or the extra one (california)
    const counts =
      e.kind === 'through'
        ? { 'three-stud': 1, california: 2, ladder: 1 }
        : { 'three-stud': 2, california: 1, ladder: 1 };
    for (let k = 0; k < counts[e.style]; k++)
      stud(`studs/corner/${which}/${k}`, claim(x0 + sign * k * STUD_T), zPlateTop, zTopBottom);
    if (e.style === 'ladder' && e.kind === 'butt' && full) {
      // blocking between the corner stud and the first field stud, every 24"
      for (let k = 0, z = zPlateTop + 600; z < zTopBottom - 50; k++, z += 600)
        parts.push({
          roleKey: `blocking/ladder/${which}/${k}`,
          catalogItemId: p.studItem,
          transform: placeLinear(
            { x: x0 + sign * 2 * STUD_T, y: 0, z },
            { x: x0 + sign * 4.5 * STUD_T, y: 0, z },
            { roll: Math.PI / 2 },
          ).transform,
          dims: { kind: 'linear', length: 2.5 * STUD_T },
          layer: 'framing',
        });
    }
  };
  endStud('start');
  endStud('end');
  p.tees.forEach((t, n) => {
    for (const [k, sx] of [-1, 1].entries())
      stud(`studs/tee/${n}/${k}`, claim(t.at + sx * (depth / 2 + half)), zPlateTop, zTopBottom);
  });

  // openings' own members
  const headerItem = (o: Open) => item(o.p.header.item);
  for (const o of opens) {
    const key = `opening:${o.id}`;
    const jackX = [o.xl - half, o.xr + half];
    const kingX = [o.xl - STUD_T - half, o.xr + STUD_T + half];
    (['l', 'r'] as const).forEach((side, i) => {
      stud(`${key}/king/${side}`, claim(kingX[i]!), zPlateTop, zTopBottom);
      // the trimmer stands on the plate (or the floor, for a door) and carries the header
      stud(`${key}/jack/${side}`, claim(jackX[i]!), o.p.kind === 'door' ? base : zPlateTop, o.top);
    });
    const [hw] = profileSize(headerItem(o));
    const span = o.xr - o.xl + 2 * STUD_T;
    for (let k = 0; k < o.p.header.plies; k++) {
      const y = (k - (o.p.header.plies - 1) / 2) * STUD_T;
      parts.push({
        roleKey: `${key}/header/${k}`,
        catalogItemId: o.p.header.item,
        transform: placeLinear(
          { x: o.xl - STUD_T, y, z: o.top + hw / 2 },
          { x: o.xr + STUD_T, y, z: o.top + hw / 2 },
          { roll: Math.PI / 2 },
        ).transform,
        dims: { kind: 'linear', length: span },
        layer: 'framing',
      });
    }
    if (o.p.kind === 'window')
      parts.push({
        roleKey: `${key}/sill`,
        catalogItemId: p.studItem,
        transform: placeLinear(
          { x: o.xl, y: 0, z: o.bottom - half },
          { x: o.xr, y: 0, z: o.bottom - half },
        ).transform,
        dims: { kind: 'linear', length: o.xr - o.xl },
        layer: 'framing',
      });
  }

  // field studs on the grid, left out where something else stands
  const fromEnd = p.layoutFrom === 'end';
  const stepsMax = Math.ceil(L / p.spacing) + 1;
  const inOpening = (x: number): Open | undefined =>
    opens.find((o) => x > o.xl - 2 * STUD_T - half && x < o.xr + 2 * STUD_T + half);
  for (let n = 0; n <= stepsMax; n++) {
    const x = fromEnd ? L - n * p.spacing : n * p.spacing;
    if (x <= startX + STUD_T || x >= endX - STUD_T) continue;
    if (taken.some((t) => Math.abs(t - x) < STUD_T - 1e-6)) continue;
    const o = inOpening(x);
    const label = fromEnd ? `e${n}` : String(n);
    if (!o) {
      stud(`studs/field/${label}`, x, zPlateTop, zTopBottom);
      continue;
    }
    // a stud that would stand in an opening becomes a cripple above the header (and below a window's sill)
    if (x > o.xl - half && x < o.xr + half) {
      const [hw] = profileSize(headerItem(o));
      stud(`opening:${o.id}/cripple/top/${label}`, x, o.top + hw, zTopBottom);
      if (o.p.kind === 'window')
        stud(`opening:${o.id}/cripple/bottom/${label}`, x, zPlateTop, o.bottom - STUD_T);
    }
  }

  // ── plates ──
  const bottomItem = p.plates.bottomItem ?? p.studItem;
  const supports = [...studXs].sort((a, b) => a - b);
  const doors = opens.filter((o) => o.p.kind === 'door');
  const bottomRuns: Array<[number, number]> = [];
  let cursor = startX;
  for (const d of doors) {
    if (d.xl > cursor) bottomRuns.push([cursor, d.xl]);
    cursor = Math.max(cursor, d.xr);
  }
  if (endX > cursor) bottomRuns.push([cursor, endX]);
  let pi = 0;
  const plate = (
    roleKey: (i: number) => string,
    id: string,
    from: number,
    to: number,
    z: number,
    shift: number,
  ): void => {
    const max = longestStock(item(id));
    const { pieces, unsupported } = splitAtSupports(
      to - from,
      supports.map((s) => s - from),
      max,
      shift,
    );
    if (unsupported > 0)
      diagnostics.push({
        severity: 'info',
        code: 'PLATE_SPLICE_OFF_STUD',
        message: 'A plate splice does not fall on a stud',
      });
    pieces.forEach(([s, e], k) =>
      parts.push({
        roleKey: roleKey(k),
        catalogItemId: id,
        transform: placeLinear({ x: from + s, y: 0, z }, { x: from + e, y: 0, z }).transform,
        dims: { kind: 'linear', length: e - s },
        layer: 'framing',
      }),
    );
  };
  for (const [a, b] of bottomRuns) {
    plate((k) => `plates/bottom/${pi + k}`, bottomItem, a, b, base + half, 0);
    pi += splitAtSupports(b - a, [], longestStock(item(bottomItem))).pieces.length;
  }
  for (let n = 0; n < topN; n++) {
    // the second plate is shifted so its splices fall away from the first's, and it laps the corners
    const lap = n === 1 ? (p.ends.start.kind === 'butt' ? -0 : 0) : 0;
    plate(
      (k) => `plates/top/${n}/${k}`,
      p.studItem,
      startX + lap,
      endX,
      zTopBottom + half + n * STUD_T,
      n * 600,
    );
  }

  // ── layers ──
  const face: Polygon = {
    outer: [
      { x: startX, y: base },
      { x: endX, y: base },
      { x: endX, y: base + p.height },
      { x: startX, y: base + p.height },
    ],
  };
  const rects = opens.map((o) => ({
    outer: [
      { x: o.xl, y: o.bottom },
      { x: o.xr, y: o.bottom },
      { x: o.xr, y: o.top },
      { x: o.xl, y: o.top },
    ],
  }));
  const cut = rects.length ? difference([face], rects) : [face];
  const netArea = cut.reduce((s, q) => s + polygonArea(q), 0);
  const exterior = p.layers.map((l, i) => ({ l, i })).filter((x) => x.l.side === 'exterior');
  const interior = p.layers.map((l, i) => ({ l, i })).filter((x) => x.l.side === 'interior');
  // exterior layers build outward from the framing (the last in the list is next to it); sheets extrude toward -y from where they are put
  const place: Array<{ l: z.infer<typeof Layer>; i: number; y: number }> = [];
  let ye = depth / 2;
  for (const { l, i } of [...exterior].reverse()) {
    place.push({ l, i, y: -ye });
    ye += item(l.item)?.sheet?.thickness ?? 0;
  }
  let yi = depth / 2;
  for (const { l, i } of interior) {
    yi += item(l.item)?.sheet?.thickness ?? 0;
    place.push({ l, i, y: yi });
  }
  for (const { l, i, y } of place) {
    const sheet = item(l.item)?.sheet;
    if ((l.kind === 'sheathing' || l.kind === 'drywall') && sheet) {
      if (massing) {
        parts.push({
          roleKey: `layer:${i}/area`,
          catalogItemId: l.item,
          transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
          dims: { kind: 'coverage', area: netArea },
          layer: 'finish',
        });
        continue;
      }
      const w = l.orientation === 'vertical' ? sheet.width : sheet.length;
      const h = l.orientation === 'vertical' ? sheet.length : sheet.width;
      for (const region of cut)
        for (const c of fillSheets(
          region,
          { width: w, length: h },
          { stagger: l.stagger, origin: { x: startX, y: base } },
        )) {
          const outline: PartDims = {
            kind: 'sheet',
            ...(l.orientation === 'horizontal' ? { grainAngle: 0 } : {}),
            outline: {
              outer: c.outline.outer.map((q) => ({ x: q.x, y: q.y })),
              ...(c.outline.holes
                ? { holes: c.outline.holes.map((hole) => hole.map((q) => ({ x: q.x, y: q.y }))) }
                : {}),
            },
          };
          parts.push({
            roleKey: `layer:${i}/sheet/${c.row}/${c.col}`,
            catalogItemId: l.item,
            transform: { position: { x: 0, y, z: 0 }, rotation: STAND_UP },
            dims: outline,
            ...(sheetFasteners[l.kind] ? { fastening: sheetFasteners[l.kind]! } : {}),
            layer: l.kind === 'drywall' ? 'finish' : 'sheathing',
          });
        }
    } else
      parts.push({
        roleKey: `layer:${i}/area`,
        catalogItemId: l.item,
        transform: { position: { x: 0, y, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
        dims: { kind: 'coverage', area: netArea },
        layer: 'finish',
      });
  }
  // ── finishing the drywall: tape and compound over its area, bead down the outside corners
  const drywallLayers = p.layers.filter((l) => l.kind === 'drywall');
  if (p.drywallFinish && drywallLayers.length > 0) {
    const df = p.drywallFinish;
    const area = netArea * drywallLayers.length;
    const cover = (key: string, itemId: string, a: number): void => {
      parts.push({
        roleKey: key,
        catalogItemId: itemId,
        transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
        dims: { kind: 'coverage', area: a },
        layer: 'finish',
      });
    };
    if (df.tape) cover('drywall/tape', df.tape, area);
    if (df.compound) cover('drywall/compound', df.compound, area);
    if (df.cornerBead && df.outsideCorners > 0)
      cover('drywall/cornerBead', df.cornerBead, df.outsideCorners * p.height);
  }

  // ── the faces a finish can go on: each side of the wall, at the outside of its last layer, with the openings taken out
  const surfaces: GeneratedSurface[] = [];
  const mirror = (poly: Polygon): Polygon => ({
    outer: poly.outer.map((q) => ({ x: -q.x, y: q.y })).reverse(),
    ...(poly.holes
      ? { holes: poly.holes.map((h) => h.map((q) => ({ x: -q.x, y: q.y })).reverse()) }
      : {}),
  });
  const asOutline = (poly: Polygon) => ({
    outer: poly.outer.map((q) => ({ x: q.x, y: q.y })),
    ...(poly.holes ? { holes: poly.holes.map((h) => h.map((q) => ({ x: q.x, y: q.y }))) } : {}),
  });
  // the inside looks along -y at the wall, with the wall's x running right to left; the outside along +y with x running left to right
  const INTERIOR_TURN = { x: 0, y: Math.SQRT1_2, z: Math.SQRT1_2, w: 0 };
  const EXTERIOR_TURN = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
  cut.forEach((poly, i) => {
    const sub = cut.length === 1 ? '' : `/${i}`;
    surfaces.push({
      id: `interior${sub}`,
      label: 'Interior face',
      kind: 'wall',
      side: 'interior',
      outline: asOutline(mirror(poly)),
      transform: { position: { x: 0, y: yi, z: 0 }, rotation: INTERIOR_TURN },
    });
    surfaces.push({
      id: `exterior${sub}`,
      label: 'Exterior face',
      kind: 'wall',
      side: 'exterior',
      outline: asOutline(poly),
      transform: { position: { x: 0, y: -ye, z: 0 }, rotation: EXTERIOR_TURN },
    });
  });
  return { parts, diagnostics, surfaces };
}

export const wallDefinition: AssemblyDefinition<WallParams> = {
  type: 'wall',
  version: 1,
  paramsSchema: WallParams as z.ZodType<WallParams, unknown>,
  migrations: [],
  defaults: (ctx) =>
    WallParams.parse({
      height: ctx.settings.defaults.wallHeight ?? 2466.975,
      spacing: ctx.settings.defaults.studSpacing ?? 406.4,
      layers: [
        { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
        { kind: 'insulation', item: 'insulation.batt.r13', side: 'interior' },
        { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
      ],
    }),
  generate: generateWall,
  footprint: (p) => ({
    outer: [
      { x: 0, y: -44.45 },
      { x: p.length, y: -44.45 },
      { x: p.length, y: 44.45 },
      { x: 0, y: 44.45 },
    ],
  }),
};
