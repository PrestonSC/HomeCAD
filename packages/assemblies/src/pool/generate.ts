import {
  TRANSFORM_IDENTITY,
  transformPoint,
  type Diagnostic,
  type PartDims,
  type Vec3,
} from '@homecad/core';
import { z } from 'zod';
import { placeLinear } from '../lib/layout';
import { displayLayer as baseDisplayLayer, rectOutline } from '../lib/display';
import { bboxOf, depthAt, grow, rectangleRing, volumeBelow, wettedArea } from '../lib/pool';
import { paletteFrom } from '../furnishing/kit';
import { buildModel, hasModel } from '../furnishing/models';
import { longestStock, splitRun } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';

const IN = 25.4;
const FT = 304.8;
const Pt = z.object({ x: z.number(), y: z.number() });
const GALLON_MM3 = 3_785_411.784;

/**
 * A swimming pool. Frame: the pool's own plan, x along its length from the shallow end; z = 0 is the top of the coping (the deck).
 * The water stands `waterlineOffset` below that.
 */
export const PoolParams = z.object({
  shape: z
    .discriminatedUnion('kind', [
      z.object({
        kind: z.literal('rectangle'),
        length: z.number().positive(),
        width: z.number().positive(),
        cornerRadius: z.number().min(0).default(0),
      }),
      /** Any other shape: the outline of the water at the coping, counter-clockwise. */
      z.object({ kind: z.literal('freeform'), outline: z.array(Pt).min(3) }),
    ])
    .default({ kind: 'rectangle', length: 32 * FT, width: 16 * FT, cornerRadius: 0 }),
  waterlineOffset: z
    .number()
    .min(0)
    .default(6 * IN),
  depthProfile: z
    .object({
      shallow: z
        .number()
        .positive()
        .default(3.5 * FT),
      deep: z
        .number()
        .positive()
        .default(8 * FT),
      breakAt: z.number().min(0).max(1).default(0.4),
      transitionLength: z
        .number()
        .min(0)
        .default(12 * FT),
    })
    .default({ shallow: 3.5 * FT, deep: 8 * FT, breakAt: 0.4, transitionLength: 12 * FT }),
  construction: z.enum(['gunite', 'vinylLiner']).default('gunite'),
  shell: z
    .object({
      thickness: z
        .number()
        .positive()
        .default(8 * IN),
      gunite: z.string().default('pool.gunite.shotcrete'),
      rebarItem: z.string().default('concrete.rebar.4'),
      rebarSpacing: z
        .number()
        .positive()
        .default(12 * IN),
      /** What the bare shotcrete looks like (it is grey; coloured shotcrete is a tint added to the mix). */
      color: z.string().default('#9b9b97'),
    })
    .default({
      thickness: 8 * IN,
      gunite: 'pool.gunite.shotcrete',
      rebarItem: 'concrete.rebar.4',
      rebarSpacing: 12 * IN,
      color: '#9b9b97',
    }),
  /** A vinyl liner and the sand bottom under it. */
  liner: z
    .object({
      item: z.string().default('pool.liner.vinyl-16x32'),
      bottomItem: z.string().default('aggregate.fill-sand'),
      bottomThickness: z.number().default(2 * IN),
      /** The liner's colour or print, as drawn. */
      color: z.string().default('#5aa9d6'),
    })
    .default({
      item: 'pool.liner.vinyl-16x32',
      bottomItem: 'aggregate.fill-sand',
      bottomThickness: 2 * IN,
      color: '#5aa9d6',
    }),
  interior: z
    .object({
      item: z.string().default('pool.plaster.white'),
      thickness: z
        .number()
        .positive()
        .default(0.5 * IN),
      /** The colour of the finish as drawn (white plaster over grey shotcrete shows a pale blue under water; pebble and quartz finishes are coloured). */
      color: z.string().default('#cfe3ea'),
    })
    .nullable()
    .default({ item: 'pool.plaster.white', thickness: 0.5 * IN, color: '#cfe3ea' }),
  tileLine: z
    .object({
      item: z.string().default('pool.tile.waterline-6x6'),
      color: z.string().optional(),
    })
    .nullable()
    .default({ item: 'pool.tile.waterline-6x6' }),
  coping: z
    .object({
      item: z.string().default('masonry.coping.bullnose-12'),
      /** How far the coping reaches out from the water's edge. */
      width: z
        .number()
        .positive()
        .default(12 * IN),
      color: z.string().optional(),
    })
    .nullable()
    .default({ item: 'masonry.coping.bullnose-12', width: 12 * IN }),
  /** Steps down into the shallow end: a corner set, or the whole width of the end. */
  steps: z
    .object({
      kind: z.enum(['none', 'corner', 'full']).default('corner'),
      treads: z.number().int().min(1).max(6).default(3),
      treadDepth: z
        .number()
        .positive()
        .default(12 * IN),
      /** How far the top tread is below the coping. */
      firstDrop: z
        .number()
        .positive()
        .default(12 * IN),
      riser: z
        .number()
        .positive()
        .default(10 * IN),
      /** Corner steps: how wide, and which side of the shallow end they are in. */
      width: z
        .number()
        .positive()
        .default(4 * FT),
      side: z.enum(['south', 'north']).default('south'),
      /** A stainless handrail down each open side of the steps. */
      handrails: z.boolean().default(true),
    })
    .default({
      kind: 'corner',
      treads: 3,
      treadDepth: 12 * IN,
      firstDrop: 12 * IN,
      riser: 10 * IN,
      width: 4 * FT,
      side: 'south',
      handrails: true,
    }),
  /** The pipes from the skimmers and drains to the pump, and from the filter to the returns. */
  plumbing: z.object({ enabled: z.boolean().default(true) }).default({ enabled: true }),
  /** Room left round the shell when it is dug, and under it. */
  overDig: z
    .object({
      side: z
        .number()
        .min(0)
        .default(24 * IN),
      below: z
        .number()
        .min(0)
        .default(12 * IN),
    })
    .default({ side: 24 * IN, below: 12 * IN }),
  fittings: z
    .object({
      skimmers: z.number().int().min(0).default(2),
      returns: z.number().int().min(0).default(4),
      mainDrains: z.number().int().min(0).default(2),
      ladders: z.number().int().min(0).default(1),
      /** Which end the ladders stand at. */
      ladderEnd: z.enum(['deep', 'shallow']).default('deep'),
      /** Underwater lights (about one for every 300 sq ft of water). */
      lights: z.number().int().min(0).default(2),
      /** Where each light goes, in the pool's plan, when it is not left to be spaced along the wall (the first `lights` are used). */
      lightPositions: z.array(Pt).default([]),
      /** Where each skimmer goes along the north wall, when it is not left to be spaced. */
      skimmerPositions: z.array(Pt).default([]),
      /** A gas heater on the equipment pad. */
      heater: z.boolean().default(false),
    })
    .default({
      skimmers: 2,
      returns: 4,
      mainDrains: 2,
      ladders: 1,
      ladderEnd: 'deep',
      lights: 2,
      lightPositions: [],
      skimmerPositions: [],
      heater: false,
    }),
  equipment: z.boolean().default(true),
  /** Whether a diving board is planned: it needs a deep end of 8 ft. */
  diving: z.boolean().default(false),
  /** The fence round the pool, if it is one of this project's fence assemblies. */
  fenceId: z.string().optional(),
});
export type PoolParams = z.infer<typeof PoolParams>;

const tint = (
  item: string,
  color: string | undefined,
): Pick<GeneratedPart, 'finish'> | Record<string, never> =>
  color ? { finish: [{ catalogItemId: item, color }] } : {};
const bulk = (mm3: number): PartDims => ({ kind: 'bulk', volume: { mode: 'explicit', mm3 } });
const rotZ = (a: number) => ({ x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) });

/** The water outline at the coping, from the shape. */
export function poolRing(p: PoolParams): Array<{ x: number; y: number }> {
  return p.shape.kind === 'rectangle'
    ? rectangleRing(p.shape.length, p.shape.width, p.shape.cornerRadius)
    : p.shape.outline.map((q) => ({ x: q.x, y: q.y }));
}

/** A bank this much higher than the coping is nothing to worry about, mm. */
export const BANK_TOLERANCE = 6 * IN;
/** How far from the coping the ground is looked at for a bank, mm. */
export const BANK_REACH = 4 * FT;

/**
 * Where the pool's level is (the average ground under it, as the pool is laid flat there) and how far the ground a few feet round it
 * stands above that. Both are in the pool's own frame, measured from its origin height.
 */
export function poolBank(p: PoolParams, ctx: GenContext): { level: number; rise: number } {
  const ring = poolRing(p);
  const at = (q: { x: number; y: number }): number => {
    const w = transformPoint(ctx.world, { x: q.x, y: q.y, z: 0 });
    return ctx.site.elevationAt(w.x, w.y) - ctx.world.position.z;
  };
  const cx = ring.reduce((a, q) => a + q.x, 0) / ring.length;
  const cy = ring.reduce((a, q) => a + q.y, 0) / ring.length;
  const mine = [...ring, { x: cx, y: cy }];
  const level = mine.reduce((a, q) => a + at(q), 0) / mine.length;
  const { x0, y0, x1, y1 } = bboxOf(ring);
  const m = (p.coping?.width ?? 0) + BANK_REACH;
  let top = level;
  const n = 12;
  for (let i = 0; i <= n; i++) {
    const x = x0 - m + ((x1 - x0 + 2 * m) * i) / n;
    const y = y0 - m + ((y1 - y0 + 2 * m) * i) / n;
    for (const q of [
      { x, y: y0 - m },
      { x, y: y1 + m },
      { x: x0 - m, y },
      { x: x1 + m, y },
    ])
      top = Math.max(top, at(q));
  }
  return { level, rise: top - level };
}

export interface PoolVolumes {
  /** mm³ of water. */
  readonly water: number;
  readonly waterGallons: number;
  /** The concrete of a gunite shell, mm³. */
  readonly shell: number;
  /** Everything dug out: the shell's outer volume with the over-dig, mm³. */
  readonly excavation: number;
  /** The shell's own outer volume, before over-dig. */
  readonly shellOuter: number;
  /** Water-touching surface, mm². */
  readonly wetted: number;
}

/** The volumes of a pool, measured from its shape and depth profile (and used by the generator and the tests). */
export function poolVolumes(p: PoolParams): PoolVolumes {
  const ring = poolRing(p);
  const { x0, x1 } = bboxOf(ring);
  const L = x1 - x0;
  const depth = (x: number): number => depthAt(p.depthProfile, L, x - x0);
  const t = p.shell.thickness;
  const water = volumeBelow(ring, (x) => Math.max(0, depth(x) - p.waterlineOffset));
  const cavity = volumeBelow(ring, depth);
  const shellOuter = volumeBelow(grow(ring, t), depth, t);
  const excavation = volumeBelow(grow(ring, t + p.overDig.side), depth, t + p.overDig.below);
  return {
    water,
    waterGallons: water / GALLON_MM3,
    shell: shellOuter - cavity,
    excavation,
    shellOuter,
    wetted: wettedArea(ring, depth, p.waterlineOffset),
  };
}

/**
 * The shell as something to look at: a stepped floor and four walls for a rectangular pool (the depth profile cut into slices),
 * a flat floor and a wall ring at the deep end's depth for any other shape. Drawing only: the gunite is bought by the volume above.
 */
function poolShellDisplay(
  p: PoolParams,
  ring: ReadonlyArray<{ x: number; y: number }>,
  depth: (x: number) => number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color?: string,
): GeneratedPart[] {
  const t = p.shell.thickness;
  const displayLayer = (
    role: string,
    kind: Parameters<typeof baseDisplayLayer>[1],
    outline: Parameters<typeof baseDisplayLayer>[2],
    z: number,
    th: number,
    layer: string,
  ): GeneratedPart => baseDisplayLayer(role, kind, outline, z, th, layer, color);
  const out: GeneratedPart[] = [];
  if (p.shape.kind !== 'rectangle') {
    const deep = p.depthProfile.deep;
    const outer = grow(ring, t);
    out.push(displayLayer('shellFloor', 'gunite', { outer }, -deep - t, t, 'shell'));
    out.push(
      displayLayer(
        'shellWall',
        'gunite',
        { outer, holes: [[...ring].reverse()] },
        -deep,
        deep,
        'shell',
      ),
    );
    return out;
  }
  const n = Math.max(6, Math.min(24, Math.ceil((x1 - x0) / 600)));
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n;
    const b = x0 + ((x1 - x0) * (i + 1)) / n;
    const d = depth((a + b) / 2);
    out.push(
      displayLayer(`floor/${i}`, 'gunite', rectOutline(a, y0 - t, b, y1 + t), -d - t, t, 'shell'),
    );
    out.push(displayLayer(`wallS/${i}`, 'gunite', rectOutline(a, y0 - t, b, y0), -d, d, 'shell'));
    out.push(displayLayer(`wallN/${i}`, 'gunite', rectOutline(a, y1, b, y1 + t), -d, d, 'shell'));
    if (i === 0)
      out.push(
        displayLayer('wallW', 'gunite', rectOutline(x0 - t, y0 - t, x0, y1 + t), -d, d, 'shell'),
      );
    if (i === n - 1)
      out.push(
        displayLayer('wallE', 'gunite', rectOutline(x1, y0 - t, x1 + t, y1 + t), -d, d, 'shell'),
      );
  }
  return out;
}

/**
 * The surface the water touches, drawn as a thin skin laid on the inside of the shell: the floor following the depth profile and the
 * four walls (or, for a freeform pool, a flat floor and a wall ring at the deep end's depth). A vinyl liner and a plaster or pebble
 * finish are both drawn this way, in their own colour.
 */
function poolLiningDisplay(
  p: PoolParams,
  ring: ReadonlyArray<{ x: number; y: number }>,
  depth: (x: number) => number,
  box: { x0: number; y0: number; x1: number; y1: number },
  role: string,
  color: string,
  t: number,
): GeneratedPart[] {
  const { x0, y0, x1, y1 } = box;
  const out: GeneratedPart[] = [];
  const skin = (
    key: string,
    outline: Parameters<typeof baseDisplayLayer>[2],
    z: number,
    th: number,
  ): void => {
    out.push(baseDisplayLayer(`${role}/${key}`, 'plaster', outline, z, th, 'finish', color));
  };
  if (p.shape.kind !== 'rectangle') {
    const deep = p.depthProfile.deep;
    const inner = grow(ring, -t);
    skin('floor', { outer: [...ring] }, -deep, t);
    skin('wall', { outer: [...ring], holes: [[...inner].reverse()] }, -deep, deep - 20);
    return out;
  }
  const n = Math.max(6, Math.min(24, Math.ceil((x1 - x0) / 600)));
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n;
    const b = x0 + ((x1 - x0) * (i + 1)) / n;
    const d = depth((a + b) / 2);
    skin(`floor/${i}`, rectOutline(a, y0, b, y1), -d, t);
    skin(`wallS/${i}`, rectOutline(a, y0, b, y0 + t), -d, d - 20);
    skin(`wallN/${i}`, rectOutline(a, y1 - t, b, y1), -d, d - 20);
    if (i === 0) skin('wallW', rectOutline(x0, y0 + t, x0 + t, y1 - t), -d, d - 20);
    if (i === n - 1) skin('wallE', rectOutline(x1 - t, y0 + t, x1, y1 - t), -d, d - 20);
  }
  return out;
}

/** Steps down into the shallow end, as blocks each tread high: the plan rectangle they fill and the height of each tread below the coping. */
export function poolSteps(
  p: PoolParams,
  x0: number,
  y0: number,
  y1: number,
): {
  treads: Array<{ x0: number; x1: number; y0: number; y1: number; top: number }>;
  fits: number;
} {
  const st = p.steps;
  if (st.kind === 'none' || p.shape.kind !== 'rectangle') return { treads: [], fits: 0 };
  const room = p.depthProfile.shallow - st.firstDrop - 250; // leave a hand's depth above the floor at the last tread
  const fits = Math.max(0, Math.min(st.treads, Math.floor(room / st.riser) + 1));
  const ya = st.kind === 'full' ? y0 : st.side === 'south' ? y0 : Math.max(y0, y1 - st.width);
  const yb = st.kind === 'full' ? y1 : st.side === 'south' ? Math.min(y1, y0 + st.width) : y1;
  const treads = Array.from({ length: fits }, (_, i) => ({
    x0: x0 + i * st.treadDepth,
    x1: x0 + (i + 1) * st.treadDepth,
    y0: ya,
    y1: yb,
    top: -(st.firstDrop + i * st.riser),
  }));
  return { treads, fits };
}

/**
 * Where the main drains go: on the floor at the deepest part within reach of the deep wall (so on a small pool, where the slope never
 * reaches the deep end's full depth, they still sit on the floor), centred across the width and at least 3 ft apart (the
 * entrapment rule), as many as the pool is wide enough for.
 */
export function drainSpots(p: PoolParams): Array<{ x: number; y: number; depth: number }> {
  const want = p.fittings.mainDrains;
  if (want <= 0) return [];
  const ring = poolRing(p);
  const { x0, y0, x1, y1 } = bboxOf(ring);
  const L = x1 - x0;
  const W = y1 - y0;
  const depth = (x: number): number => depthAt(p.depthProfile, L, x - x0);
  // the deepest floor within the last stretch of the pool, nearest 15% of the length from the end wall
  const prefer = x1 - Math.min(L * 0.15, 1500);
  let best = { x: prefer, d: depth(prefer) };
  for (let x = x0 + L * 0.3; x <= x1 - 450; x += 50) {
    const d = depth(x);
    if (
      d > best.d + 1 ||
      (Math.abs(d - best.d) <= 1 && Math.abs(x - prefer) < Math.abs(best.x - prefer))
    )
      best = { x, d };
  }
  const SPACING = 3 * 304.8;
  const usable = W - 2 * 450;
  const fit = usable >= SPACING ? Math.floor(usable / SPACING) + 1 : 1;
  const n = Math.min(want, fit);
  const spacing = n > 1 ? Math.min(SPACING * 1.6, usable / (n - 1)) : 0;
  const yc = y0 + W / 2;
  return Array.from({ length: n }, (_, i) => ({
    x: best.x,
    y: yc + (i - (n - 1) / 2) * spacing,
    depth: best.d,
  }));
}

/**
 * Role keys: `shell` (bulk gunite), `rebar/x/<seg>.<i>` and `rebar/y/<seg>.<i>` (the floor mat), `liner`, `bottom` (vinyl),
 * `interior` (bulk plaster), `tile/<i>`, `coping/<i>` (units, with cuts), `fittings/skimmer/<i>`, `fittings/return/<i>`,
 * `fittings/drain/<i>`, `fittings/ladder/<i>`, `fittings/light/<i>`, `fittings/skimmerlid/<i>`, `steps/<i>`, `rail/<side>/<k>`, `plumbing/<line>/<k>`,
 * `equipment/pump`, `equipment/filter`; the lining is `display/lining/…` (the vinyl liner or the finish, drawn in its colour). The excavation is not a part: it is reported in the diagnostics.
 */
export function generatePool(p: PoolParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const ring = poolRing(p);
  const { x0, y0, x1, y1 } = bboxOf(ring);
  const L = x1 - x0;
  const W = y1 - y0;
  const v = poolVolumes(p);
  const depth = (x: number): number => depthAt(p.depthProfile, L, x - x0);

  // ── checks
  if (p.diving && p.depthProfile.deep < 8 * FT - 1)
    diagnostics.push({
      severity: 'warning',
      code: 'POOL_TOO_SHALLOW_FOR_DIVING',
      message: `The deep end is ${(p.depthProfile.deep / FT).toFixed(1)} ft: a diving board needs 8 ft or more`,
    });
  if (p.depthProfile.shallow > p.depthProfile.deep)
    diagnostics.push({
      severity: 'warning',
      code: 'POOL_PROFILE_BACKWARDS',
      message: 'The shallow end is deeper than the deep end',
    });
  if (!p.fenceId) {
    diagnostics.push({
      severity: 'warning',
      code: 'POOL_NO_BARRIER',
      message:
        'No barrier fence is set for this pool. Most codes require one at least 48 in high round it',
    });
  } else {
    const fence = ctx.deps[p.fenceId];
    const h = (fence?.params as { height?: number } | undefined)?.height;
    if (!fence || h === undefined)
      diagnostics.push({
        severity: 'warning',
        code: 'POOL_NO_BARRIER',
        message: 'The barrier fence chosen for this pool is missing',
      });
    else if (h < 48 * IN - 1)
      diagnostics.push({
        severity: 'warning',
        code: 'POOL_BARRIER_LOW',
        message: `The barrier fence is ${(h / IN).toFixed(0)} in high: pool barriers must be at least 48 in`,
      });
  }
  const bank = poolBank(p, ctx);
  if (bank.rise > BANK_TOLERANCE)
    diagnostics.push({
      severity: 'warning',
      code: 'POOL_BANK_ABOVE_COPING',
      message: `The ground beside the pool rises ${(bank.rise / IN).toFixed(0)} in above its coping, so the bank would cave in on it. A pool is level: hold the bank back with a retaining wall (select the pool and use “Add a retaining wall”)`,
    });
  diagnostics.push({
    severity: 'info',
    code: 'POOL_VOLUMES',
    message: `Water ${Math.round(v.waterGallons).toLocaleString('en-US')} gal · dig ${(v.excavation / 764_554_857.984).toFixed(1)} cu yd to be hauled off (not in the material list)`,
  });

  // ── shell
  if (p.construction === 'gunite') {
    parts.push({
      roleKey: 'shell',
      catalogItemId: p.shell.gunite,
      transform: { position: { x: 0, y: 0, z: 0 }, rotation: TRANSFORM_IDENTITY.rotation },
      dims: bulk(v.shell),
      layer: 'shell',
    });
    parts.push(...poolShellDisplay(p, ring, depth, x0, y0, x1, y1, p.shell.color));
    // a floor mat of bars along and across, in straight pieces that follow the profile
    if (ctx.lod !== 'massing' && p.shape.kind === 'rectangle') {
      const bar = ctx.catalog.get(p.shell.rebarItem);
      const max = longestStock(bar, 6096);
      const prof = p.depthProfile;
      const bx = x0 + prof.breakAt * L;
      const ex = Math.min(x1, bx + prof.transitionLength);
      const stations: Array<[number, number]> = [
        [x0, depth(x0)],
        [bx, depth(bx)],
        [ex, depth(ex)],
        [x1, depth(x1)],
      ];
      const segs = stations
        .slice(0, -1)
        .map((a, i) => [a, stations[i + 1]!] as const)
        .filter(([a, b]) => b[0] - a[0] > 1);
      const zFloor = (d: number): number => -d + p.shell.thickness / 2;
      const margin = 75;
      const nAlong = Math.ceil((W - 2 * margin) / p.shell.rebarSpacing) + 1;
      segs.forEach(([a, b], si) => {
        for (let k = 0; k < nAlong; k++) {
          const y = y0 + margin + ((W - 2 * margin) * k) / Math.max(1, nAlong - 1);
          const from: Vec3 = { x: a[0], y, z: zFloor(a[1]) };
          const to: Vec3 = { x: b[0], y, z: zFloor(b[1]) };
          const run = Math.hypot(to.x - from.x, to.z - from.z);
          splitRun(run, max, 40 * 12.7).forEach(([s, e], i) => {
            const f = (d: number): Vec3 => ({
              x: from.x + ((to.x - from.x) * d) / run,
              y,
              z: from.z + ((to.z - from.z) * d) / run,
            });
            parts.push({
              roleKey: `rebar/x/${si}.${k}${i > 0 ? `.${i}` : ''}`,
              catalogItemId: p.shell.rebarItem,
              transform: placeLinear(f(s), f(e)).transform,
              dims: { kind: 'linear', length: e - s },
              layer: 'reinforcement',
            });
          });
        }
        const across = Math.ceil((b[0] - a[0] - 2 * margin) / p.shell.rebarSpacing) + 1;
        for (let k = 0; k < across; k++) {
          const t = across === 1 ? 0.5 : k / (across - 1);
          const x = a[0] + margin + (b[0] - a[0] - 2 * margin) * t;
          const d = a[1] + (b[1] - a[1]) * ((x - a[0]) / (b[0] - a[0]));
          splitRun(W - 2 * margin, max, 40 * 12.7).forEach(([s, e], i) => {
            parts.push({
              roleKey: `rebar/y/${si}.${k}${i > 0 ? `.${i}` : ''}`,
              catalogItemId: p.shell.rebarItem,
              transform: placeLinear(
                { x, y: y0 + margin + s, z: zFloor(d) + 12.7 },
                { x, y: y0 + margin + e, z: zFloor(d) + 12.7 },
              ).transform,
              dims: { kind: 'linear', length: e - s },
              layer: 'reinforcement',
            });
          });
        }
      });
    }
  } else {
    // the liner is bought as one made-to-fit sheet (counted, not drawn) and drawn as what it is: a skin over the floor and walls
    parts.push({
      roleKey: 'liner',
      catalogItemId: p.liner.item,
      transform: {
        position: { x: L / 2, y: W / 2, z: -p.depthProfile.shallow },
        rotation: TRANSFORM_IDENTITY.rotation,
      },
      dims: { kind: 'unit' },
      layer: 'shell',
    });
    // the wall panels the liner hangs on (steel or polymer) and the floor of sand and cement, drawn as the shell is
    parts.push(...poolShellDisplay(p, ring, depth, x0, y0, x1, y1, '#6f757c'));
    parts.push(
      ...poolLiningDisplay(p, ring, depth, { x0, y0, x1, y1 }, 'lining', p.liner.color, 4),
    );
    parts.push({
      roleKey: 'bottom',
      catalogItemId: p.liner.bottomItem,
      transform: {
        position: { x: 0, y: 0, z: -p.depthProfile.deep - p.liner.bottomThickness },
        rotation: TRANSFORM_IDENTITY.rotation,
      },
      dims: bulk(
        (v.shellOuter / (p.depthProfile.deep + p.shell.thickness)) * p.liner.bottomThickness,
      ),
      layer: 'shell',
    });
  }
  if (p.interior && p.construction === 'gunite')
    parts.push(
      ...poolLiningDisplay(
        p,
        ring,
        depth,
        { x0, y0, x1, y1 },
        'lining',
        p.interior.color,
        Math.max(3, p.interior.thickness / 2),
      ),
    );
  if (p.interior && p.construction === 'gunite')
    parts.push({
      roleKey: 'interior',
      catalogItemId: p.interior.item,
      transform: { position: { x: 0, y: 0, z: 0 }, rotation: TRANSFORM_IDENTITY.rotation },
      dims: bulk(v.wetted * p.interior.thickness),
      layer: 'finish',
    });

  // ── tile along the waterline, and coping round the edge
  if (ctx.lod !== 'massing') {
    const tile = p.tileLine ? ctx.catalog.get(p.tileLine.item)?.unit?.size : undefined;
    if (p.tileLine && tile) {
      let n = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!;
        const b = ring[(i + 1) % ring.length]!;
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 1) continue;
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        const count = Math.max(1, Math.ceil(len / tile.x - 1e-9));
        for (let k = 0; k < count; k++) {
          const u = Math.min(len - tile.x / 2, (k + 0.5) * tile.x);
          parts.push({
            roleKey: `tile/${n++}`,
            catalogItemId: p.tileLine.item,
            transform: {
              position: {
                x: a.x + ((b.x - a.x) * u) / len,
                y: a.y + ((b.y - a.y) * u) / len,
                z: -p.waterlineOffset - tile.z,
              },
              rotation: rotZ(ang),
            },
            dims: { kind: 'unit' },
            layer: 'finish',
            ...tint(p.tileLine.item, p.tileLine.color),
          });
        }
      }
    }
    const cop = p.coping ? ctx.catalog.get(p.coping.item)?.unit?.size : undefined;
    if (p.coping && cop) {
      const outer = grow(ring, p.coping.width);
      // along each edge of the outer ring, in the middle of the band; every other edge runs through the corners
      let n = 0;
      for (let i = 0; i < outer.length; i++) {
        const a = outer[i]!;
        const b = outer[(i + 1) % outer.length]!;
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 2 * p.coping.width + 1) continue;
        const ux = (b.x - a.x) / len;
        const uy = (b.y - a.y) / len;
        const trim = i % 2 === 0 ? 0 : p.coping.width;
        const from = trim;
        const to = len - trim;
        const ang = Math.atan2(uy, ux);
        const mid = p.coping.width / 2; // the band's middle, inward from the outer edge
        const place = (u: number, off: number): { x: number; y: number } => ({
          x: a.x + ux * u - uy * off,
          y: a.y + uy * u + ux * off,
        });
        const count = Math.max(1, Math.ceil((to - from) / cop.x - 1e-9));
        for (let k = 0; k < count; k++) {
          const s = from + k * cop.x;
          const e = Math.min(to, s + cop.x);
          if (e - s < 25) continue;
          if (Math.abs(e - s - cop.x) < 0.5) {
            const c = place((s + e) / 2, mid);
            parts.push({
              roleKey: `coping/${n++}`,
              catalogItemId: p.coping.item,
              transform: { position: { x: c.x, y: c.y, z: -cop.z }, rotation: rotZ(ang) },
              dims: { kind: 'unit' },
              layer: 'coping',
              ...tint(p.coping.item, p.coping.color),
            });
          } else {
            const w = cop.y;
            const corners = [
              place(s, mid - w / 2),
              place(e, mid - w / 2),
              place(e, mid + w / 2),
              place(s, mid + w / 2),
            ];
            parts.push({
              roleKey: `coping/${n++}`,
              catalogItemId: p.coping.item,
              transform: {
                position: { x: 0, y: 0, z: -cop.z },
                rotation: TRANSFORM_IDENTITY.rotation,
              },
              dims: { kind: 'cutUnit', outline: { outer: corners } },
              layer: 'coping',
              ...tint(p.coping.item, p.coping.color),
            });
          }
        }
      }
    }

    // ── fittings and equipment
    const f = p.fittings;
    // a fitting or piece of equipment: the counted product, and when the catalog has a model for it, the model drawn in its place
    // (`yaw` turns its front, which is +y, toward the water: +y on the south wall, −y on the north)
    const at = (key: string, item: string, x: number, y: number, z: number, yaw = 0): void => {
      parts.push({
        roleKey: key,
        catalogItemId: item,
        transform: { position: { x, y, z }, rotation: TRANSFORM_IDENTITY.rotation },
        dims: { kind: 'unit' },
        layer: 'fittings',
      });
      const it = ctx.catalog.get(item);
      const spec = it?.unit?.model;
      if (!it?.unit || !spec || !hasModel(spec)) return;
      const s = it.unit.size;
      const palette = paletteFrom(
        it.appearance?.color ?? '#b0b0b0',
        (it.appearance?.metalness ?? 0) > 0.15,
      );
      for (const q of buildModel(spec, { w: s.x, d: s.y, h: s.z }, palette, {}, { x, y, z, yaw }))
        parts.push({ ...q, roleKey: `${key}/${q.roleKey}`, layer: 'fittings' });
    };
    const drains = drainSpots(p);
    if (drains.length < f.mainDrains)
      diagnostics.push({
        severity: 'warning',
        code: 'POOL_DRAIN_SPACING',
        message: `Main drains must be at least 3 ft apart: this pool is too narrow for ${f.mainDrains}, so it has ${drains.length}`,
      });
    const skimmerAt = (i: number): { x: number; y: number } => {
      const q = f.skimmerPositions[i];
      return q
        ? { x: Math.max(x0, Math.min(x1, q.x)), y: y1 - 150 }
        : { x: x0 + ((i + 0.5) / f.skimmers) * L * 0.5, y: y1 - 150 };
    };
    for (let i = 0; i < f.skimmers; i++) {
      const sk = skimmerAt(i);
      at(
        `fittings/skimmer/${i}`,
        'pool.fitting.skimmer',
        sk.x,
        sk.y,
        -p.waterlineOffset - 150,
        Math.PI,
      );
      // the skimmer box: the throat that carries it up through the coping to a lid in the deck
      parts.push(
        baseDisplayLayer(
          `skimmerBox/${i}`,
          'concrete',
          rectOutline(sk.x - 190, y1, sk.x + 190, y1 + 380),
          -p.waterlineOffset - 380,
          p.waterlineOffset + 380,
          'fittings',
        ),
      );
      at(`fittings/skimmerlid/${i}`, 'pool.skimmer.lid', sk.x, y1 + 190, -30);
    }
    for (let i = 0; i < f.returns; i++)
      at(
        `fittings/return/${i}`,
        'pool.fitting.return-jet',
        x0 + ((i + 0.5) / f.returns) * L,
        y0 + 150,
        -p.waterlineOffset - 450,
      );
    drains.forEach((dr, i) =>
      at(`fittings/drain/${i}`, 'pool.fitting.main-drain', dr.x, dr.y, -dr.depth),
    );
    for (let i = 0; i < f.ladders; i++)
      at(
        `fittings/ladder/${i}`,
        'pool.ladder.stainless-3step',
        f.ladderEnd === 'deep' ? x1 - 450 - 700 * i : x0 + L * (0.12 + 0.2 * i),
        y1 + 250,
        0,
        Math.PI,
      );
    for (let i = 0; i < f.lights; i++) {
      const q = f.lightPositions[i];
      // a light sits in a niche in a wall: put it where it was asked for, on the nearest wall, or spaced along the south wall
      const lx = q
        ? Math.max(x0 + 100, Math.min(x1 - 100, q.x))
        : x0 + ((i + 0.5) / Math.max(1, f.lights)) * L;
      const ly = q ? (Math.abs(q.y - y0) <= Math.abs(q.y - y1) ? y0 + 20 : y1 - 20) : y0 + 20;
      at(
        `fittings/light/${i}`,
        'pool.light.led-color-niche',
        lx,
        ly,
        -p.waterlineOffset - 600,
        ly > (y0 + y1) / 2 ? Math.PI : 0,
      );
    }
    if (f.lights > 0)
      at(
        'equipment/transformer',
        'pool.light.transformer-300w',
        x1 + p.coping!.width + 600,
        y0 + 2000,
        0,
        -Math.PI / 2,
      );
    if (p.equipment) {
      at('equipment/pad', 'pool.equipment.pad-4x6', x1 + p.coping!.width + 900, y0 + 1000, -0);
      if (f.heater)
        at(
          'equipment/heater',
          'pool.equipment.heater-gas-250k',
          x1 + p.coping!.width + 900,
          y0 + 2300,
          0,
          -Math.PI / 2,
        );
      at(
        'equipment/pump',
        'pool.equipment.pump-1_5hp',
        x1 + p.coping!.width + 600,
        y0 + 400,
        -0,
        -Math.PI / 2,
      );
      at(
        'equipment/filter',
        'pool.equipment.filter-cartridge',
        x1 + p.coping!.width + 600,
        y0 + 1200,
        -0,
        -Math.PI / 2,
      );
    }
  }
  // ── steps down into the shallow end, with a handrail down each open side
  const { treads, fits } = poolSteps(p, x0, y0, y1);
  if (p.steps.kind !== 'none' && p.shape.kind !== 'rectangle')
    diagnostics.push({
      severity: 'info',
      code: 'POOL_STEPS_RECTANGLE_ONLY',
      message: 'Steps are drawn in a rectangular pool; a freeform pool has none yet (use a ladder)',
    });
  else if (p.steps.kind !== 'none' && fits < p.steps.treads)
    diagnostics.push({
      severity: 'warning',
      code: 'POOL_STEPS_TOO_DEEP',
      message: `The shallow end is ${(p.depthProfile.shallow / IN).toFixed(0)} in deep, so only ${fits} of the ${p.steps.treads} steps fit at ${(p.steps.riser / IN).toFixed(0)} in each; make the shallow end deeper or the risers shorter`,
    });
  if (p.steps.kind === 'none' && p.fittings.ladders === 0)
    diagnostics.push({
      severity: 'warning',
      code: 'POOL_NO_WAY_OUT',
      message:
        'There are no steps and no ladder: a pool needs at least one way out (two over 20 ft)',
    });
  const stepColor = p.construction === 'gunite' ? (p.interior?.color ?? '#cfe3ea') : p.liner.color;
  treads.forEach((t, i) => {
    const bottom = -depth((t.x0 + t.x1) / 2);
    parts.push(
      baseDisplayLayer(
        `steps/${i}`,
        'plaster',
        rectOutline(t.x0, t.y0, t.x1, t.y1),
        bottom,
        Math.max(1, t.top - bottom),
        'finish',
        stepColor,
      ),
    );
  });
  if (treads.length > 0 && p.steps.handrails && ctx.lod !== 'massing') {
    const first = treads[0]!;
    const last = treads[treads.length - 1]!;
    const sides =
      p.steps.kind === 'full'
        ? [first.y0 + 90, first.y1 - 90]
        : [p.steps.side === 'south' ? first.y1 - 90 : first.y0 + 90];
    const px = x0 - 120; // in the coping, beside the top of the steps
    const ex = last.x1 - 120;
    const rise = 900;
    const rail = (key: string, a: Vec3, b: Vec3): void => {
      const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      if (len < 1) return;
      parts.push({
        roleKey: key,
        catalogItemId: 'pool.safety.handrail-stainless',
        transform: placeLinear(a, b).transform,
        dims: { kind: 'linear', length: len },
        layer: 'fittings',
      });
    };
    sides.forEach((y, k) => {
      rail(`rail/${k}/post-top`, { x: px, y, z: 0 }, { x: px, y, z: rise });
      rail(`rail/${k}/run`, { x: px, y, z: rise }, { x: ex, y, z: last.top + rise });
      rail(`rail/${k}/post-foot`, { x: ex, y, z: last.top + rise }, { x: ex, y, z: last.top });
      // two sockets in the deck for each rail, counted
      parts.push({
        roleKey: `rail/${k}/anchor`,
        catalogItemId: 'pool.safety.handrail-anchor',
        transform: { position: { x: px, y, z: -150 }, rotation: TRANSFORM_IDENTITY.rotation },
        dims: { kind: 'unit' },
        layer: 'fittings',
      });
    });
  }

  // ── plumbing: suction from the skimmers and drains to the pump, return from the filter to the jets
  if (p.plumbing.enabled && p.equipment && ctx.lod !== 'massing') {
    const f = p.fittings;
    const copW = p.coping?.width ?? 0;
    const padX = x1 + copW + 600;
    const suctionY = y1 + copW + 300;
    const returnY = y0 - copW - 300;
    const zLine = -p.waterlineOffset - 450;
    const pipe = 'plumbing.pipe.pvc-2in';
    const maxLen = longestStock(ctx.catalog.get(pipe), 3048);
    const P = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
    // every pipe as the points it passes through; all turns are square, so each turn is a 90 and each branch a tee
    const runs: Array<{ key: string; pts: Vec3[] }> = [];
    const skim = Array.from(
      { length: f.skimmers },
      (_, i) => f.skimmerPositions[i]?.x ?? x0 + ((i + 0.5) / f.skimmers) * L * 0.5,
    );
    // the equipment pad: ports of the pump, filter and heater (their fronts face +x; a port is placed by its spot in the model)
    const size = (id: string): { w: number; d: number; h: number } => {
      const sz = ctx.catalog.get(id)?.unit?.size;
      return { w: sz?.x ?? 400, d: sz?.y ?? 400, h: sz?.z ?? 400 };
    };
    const pumpAt = { x: padX, y: y0 + 400 };
    const filterAt = { x: padX, y: y0 + 1200 };
    const heaterAt = { x: x1 + copW + 900, y: y0 + 2300 };
    const port = (at: { x: number; y: number }, lx: number, ly: number, z: number): Vec3 =>
      P(at.x + ly, at.y - lx, z);
    const pm = size('pool.equipment.pump-1_5hp');
    const fl = size('pool.equipment.filter-cartridge');
    const ht = size('pool.equipment.heater-gas-250k');
    const pumpIn = port(pumpAt, 0, pm.d / 2, pm.h * 0.42);
    const pumpOut = port(pumpAt, pm.w * 0.3, pm.d * 0.16, pm.h * 0.62);
    const frad = Math.min(fl.w, fl.d) / 2;
    const filterIn = port(filterAt, -frad * 0.4, fl.d / 2, fl.h * 0.16);
    const filterOut = port(filterAt, frad * 0.4, fl.d / 2, fl.h * 0.16);
    const heaterIn = port(heaterAt, -ht.w * 0.3, -ht.d * 0.35, ht.h * 0.2);
    const heaterOut = port(heaterAt, ht.w * 0.3, -ht.d * 0.35, ht.h * 0.2);
    const down = (v: Vec3): Vec3 => P(v.x, v.y, zLine);

    // suction: skimmers and drains join one header, which goes down the pad to the pump's inlet
    const suctionEnd = P(pumpIn.x, pumpIn.y, zLine);
    const headerStart = Math.min(...skim, padX);
    if (f.skimmers > 0 || f.mainDrains > 0) {
      const hx0 = f.skimmers > 0 ? Math.min(...skim) : headerStart;
      void hx0;
    }
    const drains = drainSpots(p);
    const xo = x1 + copW + 300;
    const headerFrom = f.skimmers > 0 ? Math.min(...skim) : drains.length > 0 ? xo : padX;
    if (f.skimmers > 0 || drains.length > 0) {
      runs.push({
        key: 'suction/header',
        pts: [
          P(headerFrom, suctionY, zLine),
          P(padX, suctionY, zLine),
          P(padX, suctionEnd.y, zLine),
          suctionEnd,
        ],
      });
      // up into the pump's inlet
      runs.push({ key: 'suction/pump', pts: [suctionEnd, pumpIn] });
    }
    skim.forEach((x, i) =>
      runs.push({
        key: `suction/skimmer/${i}`,
        pts: [
          P(x, y1 + 190, -p.waterlineOffset - 380),
          P(x, y1 + 190, zLine),
          P(x, suctionY, zLine),
        ],
      }),
    );
    if (drains.length > 0) {
      // each drain: down from the sump to the pipe under the floor, out through the wall, and the first rises into the header
      const ys = drains.map((d) => d.y);
      const first = drains[0]!;
      const dz = (d: { depth: number }): number => -d.depth - 150;
      runs.push({
        key: 'suction/drain/0',
        pts: [
          P(first.x, first.y, -first.depth),
          P(first.x, first.y, dz(first)),
          P(xo, first.y, dz(first)),
          P(xo, suctionY, dz(first)),
          P(xo, suctionY, zLine),
        ],
      });
      drains.slice(1).forEach((d, i) =>
        runs.push({
          key: `suction/drain/${i + 1}`,
          pts: [P(d.x, d.y, -d.depth), P(d.x, d.y, dz(d)), P(xo, d.y, dz(d))],
        }),
      );
      void ys;
    }

    // pump to filter, above ground: up from the pump's outlet, across, and down into the filter's inlet
    const rise = Math.max(pumpOut.z, filterIn.z) + 120;
    runs.push({
      key: 'pump/filter',
      pts: [
        pumpOut,
        P(pumpOut.x, pumpOut.y, rise),
        P(filterIn.x, pumpOut.y, rise),
        P(filterIn.x, filterIn.y, rise),
        filterIn,
      ],
    });
    // filter out: straight down to the return line, or through the heater first
    const jets = Array.from({ length: f.returns }, (_, i) => x0 + ((i + 0.5) / f.returns) * L);
    const lastJet = f.returns > 0 ? Math.min(...jets) : x0;
    if (p.fittings.heater) {
      runs.push({
        key: 'heater/in',
        pts: [
          filterOut,
          down(filterOut),
          P(filterOut.x, heaterIn.y, zLine),
          P(heaterIn.x, heaterIn.y, zLine),
          heaterIn,
        ],
      });
      if (f.returns > 0)
        runs.push({
          key: 'return/header',
          pts: [
            heaterOut,
            down(heaterOut),
            P(heaterOut.x, returnY, zLine),
            P(lastJet, returnY, zLine),
          ],
        });
    } else if (f.returns > 0) {
      runs.push({
        key: 'return/header',
        pts: [
          filterOut,
          down(filterOut),
          P(filterOut.x, returnY, zLine),
          P(lastJet, returnY, zLine),
        ],
      });
    }
    if (f.returns > 0)
      jets.forEach((x, i) =>
        runs.push({
          key: `return/jet/${i}`,
          pts: [P(x, returnY, zLine), P(x, y0 + 150, zLine)],
        }),
      );

    // the straight pieces, and where they meet
    type Seg = { key: string; a: Vec3; b: Vec3 };
    const segs: Seg[] = [];
    for (const r of runs)
      r.pts.slice(0, -1).forEach((a, k) => {
        const b = r.pts[k + 1]!;
        if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) >= 1)
          segs.push({ key: `${r.key}/${k}`, a, b });
      });
    const eq = (u: Vec3, v: Vec3): boolean => Math.hypot(u.x - v.x, u.y - v.y, u.z - v.z) < 1;
    const dir = (from: Vec3, to: Vec3): string => {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dz = to.z - from.z;
      const m = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
      return `${Math.round(dx / m)},${Math.round(dy / m)},${Math.round(dz / m)}`;
    };
    const inside = (v: Vec3, s: Seg): boolean => {
      const t = [s.b.x - s.a.x, s.b.y - s.a.y, s.b.z - s.a.z];
      const len2 = t[0]! ** 2 + t[1]! ** 2 + t[2]! ** 2;
      const u = ((v.x - s.a.x) * t[0]! + (v.y - s.a.y) * t[1]! + (v.z - s.a.z) * t[2]!) / len2;
      if (u <= 0.001 || u >= 0.999) return false;
      return eq(v, P(s.a.x + t[0]! * u, s.a.y + t[1]! * u, s.a.z + t[2]! * u));
    };
    const points: Vec3[] = [];
    for (const sg of segs)
      for (const v of [sg.a, sg.b]) if (!points.some((q) => eq(q, v))) points.push(v);
    let elbows = 0;
    let tees = 0;
    for (const v of points) {
      const dirs = new Set<string>();
      for (const sg of segs) {
        if (eq(sg.a, v)) dirs.add(dir(sg.a, sg.b));
        else if (eq(sg.b, v)) dirs.add(dir(sg.b, sg.a));
        else if (inside(v, sg)) {
          dirs.add(dir(sg.a, sg.b));
          dirs.add(dir(sg.b, sg.a));
        }
      }
      const n = dirs.size;
      if (n === 2) {
        const [d1, d2] = [...dirs];
        // two ways that are not opposite: a turn
        const o = d1!.split(',').map(Number);
        const q = d2!.split(',').map(Number);
        if (o[0]! * q[0]! + o[1]! * q[1]! + o[2]! * q[2]! === 0) {
          parts.push({
            roleKey: `plumbing/elbow/${elbows++}`,
            catalogItemId: 'plumbing.fitting.pvc-elbow-2in',
            transform: {
              position: { x: v.x, y: v.y, z: v.z - 38 },
              rotation: TRANSFORM_IDENTITY.rotation,
            },
            dims: { kind: 'unit' },
            layer: 'fittings',
          });
        }
      } else if (n >= 3) {
        parts.push({
          roleKey: `plumbing/tee/${tees++}`,
          catalogItemId: 'plumbing.fitting.pvc-tee-2in',
          transform: {
            position: { x: v.x, y: v.y, z: v.z - 44 },
            rotation: TRANSFORM_IDENTITY.rotation,
          },
          dims: { kind: 'unit' },
          layer: 'fittings',
        });
      }
    }
    // pipe between the fittings: each straight piece stops a hub's depth short of an elbow or tee, and the fittings are counted as parts
    let first = true;
    let total = 0;
    for (const sg of segs) {
      const len = Math.hypot(sg.b.x - sg.a.x, sg.b.y - sg.a.y, sg.b.z - sg.a.z);
      total += len;
      splitRun(len, maxLen, 25).forEach(([a0, b0], k) => {
        const at = (d: number): Vec3 =>
          P(
            sg.a.x + ((sg.b.x - sg.a.x) * d) / len,
            sg.a.y + ((sg.b.y - sg.a.y) * d) / len,
            sg.a.z + ((sg.b.z - sg.a.z) * d) / len,
          );
        parts.push({
          roleKey: `plumbing/${sg.key}${k > 0 ? `.${k}` : ''}`,
          catalogItemId: pipe,
          transform: placeLinear(at(a0), at(b0)).transform,
          dims: { kind: 'linear', length: b0 - a0 },
          layer: 'fittings',
          // valves, unions and primer for the whole system are counted once, on its first pipe
          ...(first
            ? {
                fastening: {
                  rules: [
                    {
                      catalogItemId: 'pool.plumbing.three-way-valve-2in',
                      pattern: 'count',
                      value: f.skimmers > 0 && f.mainDrains > 0 ? 1 : 0,
                    },
                    {
                      catalogItemId: 'pool.plumbing.valve-2in',
                      pattern: 'count',
                      value: 2 + f.skimmers,
                    },
                    { catalogItemId: 'pool.plumbing.union-2in', pattern: 'count', value: 4 },
                    {
                      catalogItemId: 'plumbing.cement.pvc-primer',
                      pattern: 'count',
                      value: Math.max(1, Math.ceil(segs.length / 20)),
                    },
                  ],
                } as never,
              }
            : {}),
        });
        first = false;
      });
    }
    diagnostics.push({
      severity: 'info',
      code: 'POOL_PLUMBING',
      message: `Pool plumbing: about ${(total / FT).toFixed(0)} ft of 2 in PVC with ${elbows} elbows and ${tees} tees, from ${f.skimmers} skimmer${f.skimmers === 1 ? '' : 's'} and ${f.mainDrains} drain${f.mainDrains === 1 ? '' : 's'} to the pump and from the filter to ${f.returns} return${f.returns === 1 ? '' : 's'}`,
    });
  }
  return { parts, diagnostics };
}

export const poolDefinition: AssemblyDefinition<PoolParams> = {
  type: 'pool',
  version: 1,
  paramsSchema: PoolParams as z.ZodType<PoolParams, unknown>,
  migrations: [],
  defaults: () => PoolParams.parse({}),
  dependencies: (a) => {
    const id = (a.params as { fenceId?: string }).fenceId;
    return id ? [id] : [];
  },
  generate: generatePool,
  footprint: (p) => {
    const ring = poolRing(p);
    const outer = grow(ring, p.coping?.width ?? 0);
    return { outer };
  },
};
