import {
  TRANSFORM_IDENTITY,
  transformPoint,
  type Diagnostic,
  type PartDims,
  type Vec3,
} from '@homecad/core';
import { z } from 'zod';
import { placeLinear } from '../lib/layout';
import { displayLayer, rectOutline } from '../lib/display';
import { bboxOf, depthAt, grow, rectangleRing, volumeBelow, wettedArea } from '../lib/pool';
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
    })
    .default({
      thickness: 8 * IN,
      gunite: 'pool.gunite.shotcrete',
      rebarItem: 'concrete.rebar.4',
      rebarSpacing: 12 * IN,
    }),
  /** A vinyl liner and the sand bottom under it. */
  liner: z
    .object({
      item: z.string().default('pool.liner.vinyl-16x32'),
      bottomItem: z.string().default('aggregate.fill-sand'),
      bottomThickness: z.number().default(2 * IN),
    })
    .default({
      item: 'pool.liner.vinyl-16x32',
      bottomItem: 'aggregate.fill-sand',
      bottomThickness: 2 * IN,
    }),
  interior: z
    .object({
      item: z.string().default('pool.plaster.white'),
      thickness: z
        .number()
        .positive()
        .default(0.5 * IN),
    })
    .nullable()
    .default({ item: 'pool.plaster.white', thickness: 0.5 * IN }),
  tileLine: z
    .object({ item: z.string().default('pool.tile.waterline-6x6') })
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
    })
    .nullable()
    .default({ item: 'masonry.coping.bullnose-12', width: 12 * IN }),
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
      /** Underwater lights (about one for every 300 sq ft of water). */
      lights: z.number().int().min(0).default(2),
      /** A gas heater on the equipment pad. */
      heater: z.boolean().default(false),
    })
    .default({ skimmers: 2, returns: 4, mainDrains: 2, ladders: 1, lights: 2, heater: false }),
  equipment: z.boolean().default(true),
  /** Whether a diving board is planned: it needs a deep end of 8 ft. */
  diving: z.boolean().default(false),
  /** The fence round the pool, if it is one of this project's fence assemblies. */
  fenceId: z.string().optional(),
});
export type PoolParams = z.infer<typeof PoolParams>;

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
): GeneratedPart[] {
  const t = p.shell.thickness;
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
 * Role keys: `shell` (bulk gunite), `rebar/x/<seg>.<i>` and `rebar/y/<seg>.<i>` (the floor mat), `liner`, `bottom` (vinyl),
 * `interior` (bulk plaster), `tile/<i>`, `coping/<i>` (units, with cuts), `fittings/skimmer/<i>`, `fittings/return/<i>`,
 * `fittings/drain/<i>`, `equipment/pump`, `equipment/filter`. The excavation is not a part: it is reported in the diagnostics.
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
    parts.push(...poolShellDisplay(p, ring, depth, x0, y0, x1, y1));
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
            });
          }
        }
      }
    }

    // ── fittings and equipment
    const f = p.fittings;
    const at = (key: string, item: string, x: number, y: number, z: number): void => {
      parts.push({
        roleKey: key,
        catalogItemId: item,
        transform: { position: { x, y, z }, rotation: TRANSFORM_IDENTITY.rotation },
        dims: { kind: 'unit' },
        layer: 'fittings',
      });
    };
    for (let i = 0; i < f.skimmers; i++)
      at(
        `fittings/skimmer/${i}`,
        'pool.fitting.skimmer',
        x0 + ((i + 0.5) / f.skimmers) * L * 0.5,
        y1 - 150,
        -p.waterlineOffset - 150,
      );
    for (let i = 0; i < f.returns; i++)
      at(
        `fittings/return/${i}`,
        'pool.fitting.return-jet',
        x0 + ((i + 0.5) / f.returns) * L,
        y0 + 150,
        -p.waterlineOffset - 450,
      );
    for (let i = 0; i < f.mainDrains; i++)
      at(
        `fittings/drain/${i}`,
        'pool.fitting.main-drain',
        x1 - L * 0.15,
        y0 + W * ((i + 1) / (f.mainDrains + 1)),
        -p.depthProfile.deep,
      );
    for (let i = 0; i < f.ladders; i++)
      at(
        `fittings/ladder/${i}`,
        'pool.ladder.stainless-3step',
        x0 + L * (0.12 + 0.2 * i),
        y1 + 250,
        0,
      );
    for (let i = 0; i < f.lights; i++)
      at(
        `fittings/light/${i}`,
        'pool.light.led-color-niche',
        x0 + ((i + 0.5) / Math.max(1, f.lights)) * L,
        y0 + 20,
        -p.waterlineOffset - 600,
      );
    if (f.lights > 0)
      at(
        'equipment/transformer',
        'pool.light.transformer-300w',
        x1 + p.coping!.width + 600,
        y0 + 2000,
        0,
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
        );
      at('equipment/pump', 'pool.equipment.pump-1_5hp', x1 + p.coping!.width + 600, y0 + 400, -0);
      at(
        'equipment/filter',
        'pool.equipment.filter-cartridge',
        x1 + p.coping!.width + 600,
        y0 + 1200,
        -0,
      );
    }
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
