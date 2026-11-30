import type { Diagnostic, Vec3 } from '@homecad/core';
import { z } from 'zod';
import { placeLinear } from '../lib/layout';
import { longestStock, splitRun } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';
import {
  DRAIN_CAPACITY,
  DRAIN_SLOPE,
  FIXTURE_KINDS,
  FIXTURES,
  PIPE_SIZES,
  PIPE_SYSTEMS,
  pipeItems,
} from './fixtures';

const IN = 25.4;
const FT = 304.8;

// ── fixture ──

export const FixtureParams = z.object({
  kind: z.enum(FIXTURE_KINDS).default('lavatory'),
  /** Lifts the fixture off the floor (a wall-hung sink, a water heater on a stand), mm. */
  raise: z.number().min(0).default(0),
});
export type FixtureParams = z.infer<typeof FixtureParams>;

/**
 * A plumbing fixture standing on a level, with its back at the assembly's origin and its front along +y (turn the assembly to face it).
 * Role keys: `body`. The trap, stops, supply lines and flanges that go with it are counted on the body as fastening rules.
 */
export function generateFixture(p: FixtureParams, ctx: GenContext): GenResult {
  const spec = FIXTURES[p.kind];
  const diagnostics: Diagnostic[] = [];
  const it = ctx.catalog.get(spec.item);
  const size = it?.unit?.size;
  if (!size) {
    diagnostics.push({
      severity: 'error',
      code: 'FIXTURE_NO_ITEM',
      message: `“${spec.item}” is not in the catalog`,
    });
    return { parts: [], diagnostics };
  }
  const part: GeneratedPart = {
    roleKey: 'body',
    catalogItemId: spec.item,
    transform: {
      position: { x: 0, y: size.y / 2, z: p.raise },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
    },
    dims: { kind: 'unit' },
    layer: 'plumbing',
    fastening: {
      rules: spec.hardware.map((h) => ({
        catalogItemId: h.item,
        pattern: 'count' as const,
        value: h.count,
      })),
    } as never,
  };
  return { parts: [part], diagnostics };
}

export const fixtureDefinition: AssemblyDefinition<FixtureParams> = {
  type: 'fixture',
  version: 1,
  paramsSchema: FixtureParams as z.ZodType<FixtureParams, unknown>,
  migrations: [],
  defaults: () => FixtureParams.parse({}),
  generate: generateFixture,
  footprint: () => {
    const w = 900;
    return {
      outer: [
        { x: -w / 2, y: 0 },
        { x: w / 2, y: 0 },
        { x: w / 2, y: 700 },
        { x: -w / 2, y: 700 },
      ],
    };
  },
};

// ── pipe run ──

const Pt3 = z.object({ x: z.number(), y: z.number(), z: z.number() });

export const PipeRunParams = z.object({
  system: z.enum(PIPE_SYSTEMS).default('drain'),
  size: z.enum(PIPE_SIZES).default('2'),
  /** From the fixture towards the main: a drain falls this way. */
  points: z
    .array(Pt3)
    .min(2)
    .default([
      { x: 0, y: 0, z: 0 },
      { x: 1000, y: 0, z: -21 },
    ]),
  /** Drainage fixture units this run carries, for the size check. */
  fixtureUnits: z.number().min(0).default(1),
  /** The run ends by joining another pipe (a tee is counted there). */
  joinsPipe: z.boolean().default(false),
  /** Foam insulation on hot lines. */
  insulate: z.boolean().default(false),
  /** The fixture or pipe each end was drawn from, for the checks. */
  from: z.string().nullable().default(null),
  to: z.string().nullable().default(null),
});
export type PipeRunParams = z.infer<typeof PipeRunParams>;

const HANGER_SPACING = { supply: 800, drain: 1219.2 } as const;

/**
 * A run of pipe through a list of 3-D points in the assembly's own frame (z up from the level's floor). Role keys: `pipe/<segment>/<i>`,
 * `elbow/<vertex>`, `tee`. Hangers, clamps, cement and insulation are counted as fastening rules on the first pipe.
 */
export function generatePipeRun(p: PipeRunParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const smallSize = p.size === '1/2' || p.size === '3/4' || p.size === '1';
  if (p.system === 'vent' && smallSize)
    return {
      parts,
      diagnostics: [
        {
          severity: 'error',
          code: 'PIPE_VENT_TOO_SMALL',
          message: 'A vent must be at least 1-1/4 in (use 1-1/2")',
        },
      ],
    };
  if (p.system === 'drain' && smallSize)
    return {
      parts,
      diagnostics: [
        {
          severity: 'error',
          code: 'PIPE_DRAIN_TOO_SMALL',
          message: `${p.size}" is not a drain size: use 1-1/2" or larger`,
        },
      ],
    };
  const items = pipeItems(p.system, p.size);
  const pipeItem = ctx.catalog.get(items.pipe);
  if (!pipeItem) {
    diagnostics.push({
      severity: 'error',
      code: 'PIPE_NO_ITEM',
      message: `There is no ${p.size}" ${p.system} pipe in the catalog`,
    });
    return { parts, diagnostics };
  }
  const pts = p.points;
  const supply = p.system === 'cold' || p.system === 'hot';
  const max = longestStock(pipeItem, 3048);
  const stock = supply ? 30480 : max;
  let total = 0;
  let horizontal = 0;
  let vertical = 0;
  const first = parts.length;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (len < 1) continue;
    total += len;
    const h = Math.hypot(b.x - a.x, b.y - a.y);
    horizontal += h;
    if (Math.abs(b.z - a.z) > h) vertical += Math.abs(b.z - a.z); // a fall along a run is not a riser
    splitRun(len, stock, 0).forEach(([s, e], k) => {
      const f = (t: number): Vec3 => ({
        x: a.x + ((b.x - a.x) * t) / len,
        y: a.y + ((b.y - a.y) * t) / len,
        z: a.z + ((b.z - a.z) * t) / len,
      });
      const lin = placeLinear(f(s), f(e));
      parts.push({
        roleKey: `pipe/${i}/${k}`,
        catalogItemId: items.pipe,
        transform: lin.transform,
        dims: { kind: 'linear', length: e - s },
        layer: 'plumbing',
      });
    });
    if (p.system === 'drain' && h >= 100) {
      const fall = (a.z - b.z) / h;
      if (fall < -1e-4)
        diagnostics.push({
          severity: 'error',
          code: 'PIPE_DRAIN_UPHILL',
          message: `A drain runs uphill for ${(h / FT).toFixed(1)} ft: it must fall towards the main`,
        });
      else if (fall < DRAIN_SLOPE - 1e-4)
        diagnostics.push({
          severity: 'warning',
          code: 'PIPE_DRAIN_SLOPE_LOW',
          message: `A drain falls ${((fall * 12 * IN) / IN).toFixed(2)} in a foot over ${(h / FT).toFixed(1)} ft: it needs at least 1/4 in a foot`,
        });
    }
  }
  if (parts.length === 0) return { parts, diagnostics };

  // bends: elbows where the line turns
  let elbows = 0;
  let elbow45 = 0;
  for (let i = 1; i + 1 < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const c = pts[i + 1]!;
    const u = [b.x - a.x, b.y - a.y, b.z - a.z] as const;
    const v = [c.x - b.x, c.y - b.y, c.z - b.z] as const;
    const lu = Math.hypot(...u);
    const lv = Math.hypot(...v);
    if (lu < 1 || lv < 1) continue;
    const cos = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv);
    if (cos > 0.985) continue; // straight on (a drain's slight fall is not a bend)
    const turn = Math.acos(Math.max(-1, Math.min(1, cos)));
    const is45 = turn < (67.5 * Math.PI) / 180;
    if (is45) elbow45++;
    else elbows++;
    parts.push({
      roleKey: `${is45 ? 'elbow45' : 'elbow'}/${i}`,
      catalogItemId: is45 ? items.elbow45 : items.elbow,
      transform: { position: b, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      dims: { kind: 'unit' },
      layer: 'plumbing',
    });
  }
  if (p.joinsPipe) {
    parts.push({
      roleKey: 'tee',
      catalogItemId: items.tee,
      transform: { position: pts[pts.length - 1]!, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      dims: { kind: 'unit' },
      layer: 'plumbing',
    });
  }
  const fittings = elbows + elbow45 + (p.joinsPipe ? 1 : 0);

  // what goes with it, counted on the first pipe
  const rules: Array<{ catalogItemId: string; pattern: 'count'; value: number }> = [];
  const add = (id: string, n: number): void => {
    if (n > 0) rules.push({ catalogItemId: id, pattern: 'count', value: n });
  };
  const hanger = supply ? 'plumbing.hanger.pex-clip-1_2in' : 'plumbing.hanger.strap-2in';
  const spacing = supply ? HANGER_SPACING.supply : HANGER_SPACING.drain;
  add(hanger, Math.ceil(horizontal / spacing - 1e-6) + Math.ceil(vertical / 1219.2 - 1e-6));
  if (items.clamp) add(items.clamp, 2 * fittings + 2);
  else
    add(
      p.system === 'vent' || p.system === 'drain' ? 'plumbing.cement.abs' : '',
      // an 8 oz can makes about 50 joints
      (2 * fittings + 2 + Math.ceil(total / stock)) / 50,
    );
  if (p.insulate && p.system === 'hot')
    add('plumbing.pipe-insulation-1_2in', Math.ceil(total / 1830));
  parts[first] = {
    ...parts[first]!,
    fastening: { rules: rules.filter((r) => r.catalogItemId) } as never,
  };

  // checks
  if (p.system === 'drain') {
    const cap = DRAIN_CAPACITY[p.size];
    if (cap !== undefined && p.fixtureUnits > cap)
      diagnostics.push({
        severity: 'warning',
        code: 'PIPE_DRAIN_TOO_SMALL',
        message: `A ${p.size}" drain carries at most ${cap} fixture units and this one has ${p.fixtureUnits}: use a larger pipe`,
      });
  }
  return { parts, diagnostics };
}

export const pipeRunDefinition: AssemblyDefinition<PipeRunParams> = {
  type: 'pipeRun',
  version: 1,
  paramsSchema: PipeRunParams as z.ZodType<PipeRunParams, unknown>,
  migrations: [],
  defaults: () => PipeRunParams.parse({}),
  generate: generatePipeRun,
  footprint: (p) => {
    const xs = p.points.map((q) => q.x);
    const ys = p.points.map((q) => q.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return {
      outer: [
        { x: x0, y: y0 },
        { x: x1 + 1, y: y0 },
        { x: x1 + 1, y: y1 + 1 },
        { x: x0, y: y1 + 1 },
      ],
    };
  },
};
