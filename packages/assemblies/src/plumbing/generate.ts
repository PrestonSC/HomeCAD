import type { Diagnostic, Vec3 } from '@homecad/core';
import { z } from 'zod';
import { placeLinear } from '../lib/layout';
import { Kit, paletteFrom } from '../furnishing/kit';
import { buildModel, hasModel } from '../furnishing/models';
import { longestStock, splitRun } from '../lib/stock';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';
import {
  CABLE_SYSTEMS,
  DRAIN_CAPACITY,
  SUPPLY_CAPACITY,
  ductCapacity,
  DUCT_SIZES,
  DUCT_SYSTEMS,
  WIRE,
  NM_JACKET,
  gaugeFor,
  gasCapacity,
  DRAIN_SLOPE,
  FIXTURE_KINDS,
  FIXTURES,
  PIPE_SIZES,
  PIPE_SYSTEMS,
  pipeItems,
  type DuctSize,
} from './fixtures';

const IN = 25.4;
const FT = 304.8;

// ── fixture ──

export const FixtureParams = z.object({
  kind: z.enum(FIXTURE_KINDS).default('lavatory'),
  /** Lifts the fixture off the floor (a wall-hung sink, a water heater on a stand), mm. */
  raise: z.number().min(0).default(0),
  /** In a wet place (bathroom, kitchen counter, garage, basement, outdoors): receptacles there need ground-fault protection. */
  wet: z.boolean().default(false),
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
  // a model draws it in detail; the counted body then is not drawn (its catalog item is tagged nodraw)
  const model = it?.unit?.model;
  if (model && hasModel(model)) {
    const palette = paletteFrom(
      it?.appearance?.color ?? '#d8d8d8',
      (it?.appearance?.metalness ?? 0) > 0.5,
    );
    const detail = buildModel(
      model,
      { w: size.x, d: size.y, h: size.z },
      palette,
      {},
      { x: 0, y: size.y / 2, z: p.raise },
    );
    return { parts: [part, ...detail], diagnostics };
  }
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
  /** Heat the appliances on a gas run draw, BTU/h, for the size check. */
  btu: z.number().min(0).default(0),
  /** Fixture units this run carries, for the size check: drainage units on a drain, water supply units on a hot or cold line. */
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
  const gas = p.system === 'gas';
  const hanger = gas
    ? 'plumbing.hanger.gas-strap'
    : supply
      ? 'plumbing.hanger.pex-clip-1_2in'
      : 'plumbing.hanger.strap-2in';
  // gas pipe is strapped every 6 ft (1/2 in) or 8 ft (3/4 in and larger)
  const spacing = gas
    ? p.size === '1/2'
      ? 1828.8
      : 2438.4
    : supply
      ? HANGER_SPACING.supply
      : HANGER_SPACING.drain;
  add(hanger, Math.ceil(horizontal / spacing - 1e-6) + Math.ceil(vertical / 1219.2 - 1e-6));
  if (items.clamp) add(items.clamp, 2 * fittings + 2);
  else if (gas)
    // yellow thread sealant: a roll does about 30 threaded joints
    add('plumbing.gas.thread-sealant', (2 * fittings + 2 + Math.ceil(total / stock)) / 30);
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
  if (supply && p.fixtureUnits > 0) {
    const cap = SUPPLY_CAPACITY[p.size];
    if (cap !== undefined && p.fixtureUnits > cap)
      diagnostics.push({
        severity: 'warning',
        code: 'PIPE_SUPPLY_TOO_SMALL',
        message: `A ${p.size}" ${p.system} water line serves at most ${cap} fixture units and this one has ${p.fixtureUnits}: use a larger pipe`,
      });
  }
  if (gas && p.btu > 0) {
    const cap = gasCapacity(p.size, total);
    if (cap !== null && p.btu / 1000 > cap)
      diagnostics.push({
        severity: 'error',
        code: 'PIPE_GAS_TOO_SMALL',
        message: `${(total / FT).toFixed(0)} ft of ${p.size}" gas pipe carries ${cap} MBH and the appliances on it draw ${Math.round(p.btu / 1000)} MBH: use a larger pipe`,
      });
  }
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

// ── cable run (electrical and low voltage) ──

/** The makers of breakers the catalog has, as the panel's breakers are chosen. */
export const BREAKER_BRANDS = [
  'generic',
  'sqd-qo',
  'sqd-hom',
  'siemens',
  'eaton-br',
  'ge',
] as const;
export type BreakerBrand = (typeof BREAKER_BRANDS)[number];
export const BREAKER_BRAND_NAMES: Readonly<Record<BreakerBrand, string>> = {
  generic: 'Generic',
  'sqd-qo': 'Square D QO',
  'sqd-hom': 'Square D Homeline',
  siemens: 'Siemens',
  'eaton-br': 'Eaton BR',
  ge: 'GE',
};

export const CableRunParams = z.object({
  system: z.enum(CABLE_SYSTEMS).default('power'),
  /** The cable: NM-B for power, Cat 6, coax or thermostat wire for low voltage. */
  cable: z.string().default('electrical.wire.nm-b-12-2'),
  points: z
    .array(Pt3)
    .min(2)
    .default([
      { x: 0, y: 0, z: 0 },
      { x: 1000, y: 0, z: 0 },
    ]),
  /** The breaker the circuit is on, A (set on the run that leaves the panel). */
  breakerAmps: z.number().min(0).default(0),
  /** The breaker in the panel for the circuit this run starts: a plain one, arc-fault (bedrooms, living areas) or ground-fault (wet places). */
  breaker: z.enum(['standard', 'afci', 'gfci']).default('standard'),
  /** The maker of the breaker in the panel (Square D QO or Homeline, Siemens, Eaton BR, GE): the catalog item that is counted for it. `generic` is the plain stock item. */
  breakerBrand: z.enum(BREAKER_BRANDS).default('generic'),
  /** What the circuit is expected to draw, A, for the voltage-drop check. */
  loadAmps: z.number().min(0).default(0),
  volts: z.union([z.literal(120), z.literal(240)]).default(120),
  from: z.string().nullable().default(null),
  to: z.string().nullable().default(null),
});
export type CableRunParams = z.infer<typeof CableRunParams>;

/** The conductors inside an NM-B cable by its item id (`...-12-3`): the colour of each, the ground last and bare. */
export function conductorsOf(cableId: string): Array<{ name: string; color: string }> {
  const n = /nm-b-\d+-(\d)$/.exec(cableId)?.[1];
  if (!n) return [];
  return [
    { name: 'black', color: '#1c1c1c' },
    ...(n === '3' ? [{ name: 'red', color: '#c0392b' }] : []),
    { name: 'white', color: '#f2f2f2' },
    { name: 'ground', color: '#b87333' },
  ];
}

/** The gauge in an NM-B item id (`electrical.wire.nm-b-12-2` → `'12'`), or null. */
export const gaugeOf = (cableId: string): string | null => /nm-b-(\d+)-/.exec(cableId)?.[1] ?? null;

/**
 * A run of cable through 3-D points. Role keys `cable/<segment>/<i>`. Staples (every 4.5 ft and within 12 in of each box), cable clamps, wire
 * connectors and tape are counted on the first piece. Checks: `CABLE_UNDERSIZED` (breaker bigger than the cable allows), `CABLE_VOLTAGE_DROP` (over 3 %).
 */
export function generateCableRun(p: CableRunParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const item = ctx.catalog.get(p.cable);
  if (!item) {
    diagnostics.push({
      severity: 'error',
      code: 'CABLE_NO_ITEM',
      message: `“${p.cable}” is not in the catalog`,
    });
    return { parts, diagnostics };
  }
  const max = longestStock(item, 15240);
  let total = 0;
  for (let i = 0; i + 1 < p.points.length; i++) {
    const a = p.points[i]!;
    const b = p.points[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (len < 1) continue;
    total += len;
    splitRun(len, max, 0).forEach(([s, e], k) => {
      const f = (t: number): Vec3 => ({
        x: a.x + ((b.x - a.x) * t) / len,
        y: a.y + ((b.y - a.y) * t) / len,
        z: a.z + ((b.z - a.z) * t) / len,
      });
      parts.push({
        roleKey: `cable/${i}/${k}`,
        catalogItemId: p.cable,
        transform: placeLinear(f(s), f(e)).transform,
        dims: { kind: 'linear', length: e - s },
        layer: 'electrical',
      });
    });
  }
  if (parts.length === 0) return { parts, diagnostics };
  if (p.system === 'conduit') {
    // conduit: a coupling at each joint between lengths, a strap within 3 ft of each end and every 10 ft (NEC 358.30, 352.30), a connector
    // at each end and an elbow at each change of direction; PVC is glued, so it also takes cement
    const pvc = p.cable.includes('.pvc-');
    const joints = Math.max(0, Math.ceil(total / max - 1e-6) - 1);
    const straps = Math.ceil(Math.max(0, total - 2 * 914.4) / 3048 - 1e-6) + 2;
    const bends = Math.max(0, p.points.length - 2);
    const rules: Array<{ catalogItemId: string; pattern: 'count'; value: number }> = [];
    const add = (id: string, n: number, per = 1): void => {
      if (n > 0 && ctx.catalog.get(id))
        rules.push({ catalogItemId: id, pattern: 'count', value: n / per });
    };
    if (pvc) {
      add('electrical.conduit.elbow-pvc-3_4', bends);
      add('electrical.conduit.cement-pvc', 1, Math.max(1, Math.ceil(total / 30480)));
    } else {
      add('electrical.conduit.coupling-emt-1_2', joints);
      add('electrical.conduit.connector-emt-1_2', 2);
      add('electrical.conduit.strap-emt-1_2', straps, 25);
    }
    if (pvc) add('electrical.conduit.strap-emt-1_2', straps, 25);
    parts[0] = { ...parts[0]!, fastening: { rules } as never };
  }
  if (p.system === 'power') {
    // the jacket stops at each box and the conductors go in separately: black, white and a bare ground, and in a 3-conductor cable a red
    // one as well (the travellers of a 3-way or 4-way set are the black and the red)
    const wires = conductorsOf(p.cable);
    if (wires.length > 0) {
      const kit = new Kit();
      const ends: Array<[Vec3, Vec3]> = [
        [p.points[0]!, p.points[1]!],
        [p.points[p.points.length - 1]!, p.points[p.points.length - 2]!],
      ];
      ends.forEach(([end, inner], e) => {
        const d = { x: end.x - inner.x, y: end.y - inner.y, z: end.z - inner.z };
        const len = Math.hypot(d.x, d.y, d.z) || 1;
        const u = { x: d.x / len, y: d.y / len, z: d.z / len };
        // a direction across the cable to spread them in
        const ref = Math.abs(u.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
        let w = {
          x: u.y * ref.z - u.z * ref.y,
          y: u.z * ref.x - u.x * ref.z,
          z: u.x * ref.y - u.y * ref.x,
        };
        const wl = Math.hypot(w.x, w.y, w.z) || 1;
        w = { x: w.x / wl, y: w.y / wl, z: w.z / wl };
        wires.forEach((c, i) => {
          const off = (i - (wires.length - 1) / 2) * 3.4;
          const a = { x: end.x + w.x * off, y: end.y + w.y * off, z: end.z + w.z * off };
          const tip = {
            x: a.x + u.x * 130 + w.x * off * 1.5,
            y: a.y + u.y * 130 + w.y * off * 1.5,
            z: a.z + u.z * 130 + w.z * off * 1.5,
          };
          kit.tube(
            `wire${e}-${c.name}`,
            'satin',
            c.color,
            a,
            tip,
            c.name === 'ground' ? 0.9 : 1.6,
            8,
          );
        });
      });
      parts.push(...kit.parts.map((k) => ({ ...k, layer: 'electrical' as const })));
    }
    const staples = Math.ceil(total / 1371.6 - 1e-6) + 4;
    const rules: Array<{ catalogItemId: string; pattern: 'count'; value: number }> = [
      { catalogItemId: 'electrical.staple.nm-pack', pattern: 'count', value: staples / 100 },
    ];
    // the run that leaves a panel starts a circuit: a breaker for it, and a circuit label
    if (p.breakerAmps > 0) {
      const kind =
        p.breaker === 'afci' && p.breakerAmps <= 20
          ? 'afci-'
          : p.breaker === 'gfci' && p.breakerAmps === 20
            ? 'gfci-'
            : '';
      const branded = `electrical.breaker.${p.breakerBrand}.${kind}${p.breakerAmps}a`;
      const id = `electrical.breaker.${kind}${p.breakerAmps}a`;
      // the chosen maker's breaker when the catalog has it, else the plain one
      const known =
        p.breakerBrand !== 'generic' && ctx.catalog.get(branded)
          ? branded
          : ctx.catalog.get(id)
            ? id
            : `electrical.breaker.${p.breakerAmps}a`;
      rules.push({ catalogItemId: known, pattern: 'count', value: 1 });
    }
    parts[0] = { ...parts[0]!, fastening: { rules } as never };
    const gauge = gaugeOf(p.cable);
    const w = gauge ? WIRE[gauge] : undefined;
    if (w && p.breakerAmps > w.amps)
      diagnostics.push({
        severity: 'error',
        code: 'CABLE_UNDERSIZED',
        message: `${gauge} AWG cable (${NM_JACKET[gauge ?? ''] ?? ''} jacket) is good for ${w.amps} A and this circuit is on a ${p.breakerAmps} A breaker: use ${gaugeFor(p.breakerAmps) ?? 'heavier'} AWG (${NM_JACKET[gaugeFor(p.breakerAmps) ?? ''] ?? ''} jacket) or a smaller breaker`,
      });
    if (w && p.loadAmps > 0) {
      const drop = (2 * (total / FT) * (w.ohms / 1000) * p.loadAmps) / p.volts;
      if (drop > 0.03)
        diagnostics.push({
          severity: 'warning',
          code: 'CABLE_VOLTAGE_DROP',
          message: `About ${(drop * 100).toFixed(1)}% voltage drop over ${(total / FT).toFixed(0)} ft at ${p.loadAmps} A: use heavier cable (the limit is 3%)`,
        });
    }
  }
  return { parts, diagnostics };
}

export const cableRunDefinition: AssemblyDefinition<CableRunParams> = {
  type: 'cableRun',
  version: 1,
  paramsSchema: CableRunParams as z.ZodType<CableRunParams, unknown>,
  migrations: [],
  defaults: () => CableRunParams.parse({}),
  generate: generateCableRun,
  footprint: (p) => boundsOf(p.points),
};

// ── duct run ──

export const DuctRunParams = z.object({
  system: z.enum(DUCT_SYSTEMS).default('supply'),
  /** Round duct diameter, inches. */
  size: z.enum(DUCT_SIZES).default('6'),
  style: z.enum(['flex', 'metal']).default('flex'),
  points: z
    .array(Pt3)
    .min(2)
    .default([
      { x: 0, y: 0, z: 2400 },
      { x: 1000, y: 0, z: 2400 },
    ]),
  /** Airflow it carries, CFM. */
  cfm: z.number().min(0).default(100),
  /** Wrap metal duct in insulation (supply and return in an unconditioned attic or crawl space). */
  insulate: z.boolean().default(false),
  /** The run ends by joining another duct (a tee or takeoff is counted). */
  joinsDuct: z.boolean().default(false),
  from: z.string().nullable().default(null),
  to: z.string().nullable().default(null),
});
export type DuctRunParams = z.infer<typeof DuctRunParams>;

/**
 * A round duct through 3-D points. Role keys `duct/<segment>/<i>`, `elbow/<vertex>`, `tee`, `collar/<end>`. Hangers (every 4 ft), foil tape and
 * mastic at each joint, zip ties on flex, and duct wrap are counted on the first piece. Checks: `DUCT_TOO_SMALL` (airflow over what the size carries),
 * `DUCT_FLEX_LONG` (flex over 15 ft), `DUCT_EXHAUST_FLEX` (a hood or dryer exhaust must be rigid metal).
 */
export function generateDuctRun(p: DuctRunParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const pipeId = p.style === 'metal' ? `hvac.duct.metal-${p.size}in` : `hvac.duct.flex-${p.size}in`;
  const item = ctx.catalog.get(pipeId);
  if (!item) {
    diagnostics.push({
      severity: 'error',
      code: 'DUCT_NO_ITEM',
      message: `There is no ${p.size}" ${p.style} duct in the catalog`,
    });
    return { parts, diagnostics };
  }
  const max = longestStock(item, 1524);
  let total = 0;
  for (let i = 0; i + 1 < p.points.length; i++) {
    const a = p.points[i]!;
    const b = p.points[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (len < 1) continue;
    total += len;
    splitRun(len, max, 0).forEach(([s, e], k) => {
      const f = (t: number): Vec3 => ({
        x: a.x + ((b.x - a.x) * t) / len,
        y: a.y + ((b.y - a.y) * t) / len,
        z: a.z + ((b.z - a.z) * t) / len,
      });
      parts.push({
        roleKey: `duct/${i}/${k}`,
        catalogItemId: pipeId,
        transform: placeLinear(f(s), f(e)).transform,
        dims: { kind: 'linear', length: e - s },
        layer: 'hvac',
      });
    });
  }
  if (parts.length === 0) return { parts, diagnostics };
  const pieces = parts.length;
  let elbows = 0;
  for (let i = 1; i + 1 < p.points.length; i++) {
    const a = p.points[i - 1]!;
    const b = p.points[i]!;
    const c = p.points[i + 1]!;
    const u = [b.x - a.x, b.y - a.y, b.z - a.z] as const;
    const v = [c.x - b.x, c.y - b.y, c.z - b.z] as const;
    const lu = Math.hypot(...u);
    const lv = Math.hypot(...v);
    if (lu < 1 || lv < 1) continue;
    if ((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv) > 0.985) continue;
    elbows++;
    parts.push({
      roleKey: `elbow/${i}`,
      catalogItemId: `hvac.fitting.elbow-${p.size}in`,
      transform: { position: b, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      dims: { kind: 'unit' },
      layer: 'hvac',
    });
  }
  const ends = [p.points[0]!, p.points[p.points.length - 1]!];
  ends.forEach((pt, k) =>
    parts.push({
      roleKey: `collar/${k}`,
      catalogItemId: `hvac.fitting.collar-${p.size}in`,
      transform: { position: pt, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      dims: { kind: 'unit' },
      layer: 'hvac',
    }),
  );
  if (p.joinsDuct)
    parts.push({
      roleKey: 'tee',
      catalogItemId: `hvac.fitting.tee-${p.size}in`,
      transform: { position: ends[1]!, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      dims: { kind: 'unit' },
      layer: 'hvac',
    });
  const joints = pieces - 1 + elbows + 2 + (p.joinsDuct ? 1 : 0);
  const rules: Array<{ catalogItemId: string; pattern: 'count'; value: number }> = [];
  const add = (id: string, n: number): void => {
    if (n > 0) rules.push({ catalogItemId: id, pattern: 'count', value: n });
  };
  // strap every 4 ft, from a 10 ft roll (about two hangers a foot)
  add('hvac.strap.hanger', Math.ceil(total / 1219.2 / 10));
  add('hvac.tape.foil', (joints * 2 * 0.3048) / (60 * 0.9144)); // two feet of tape a joint, from a 60 yd roll
  add('hvac.mastic', joints / 40);
  if (p.style === 'flex') add('hvac.strap.zip-tie', (joints * 2) / 100);
  if (p.insulate && p.style === 'metal') {
    const dia = Number(p.size) * IN;
    parts.push({
      roleKey: 'wrap',
      catalogItemId: 'hvac.insulation.duct-wrap',
      transform: { position: ends[0]!, rotation: { x: 0, y: 0, z: 0, w: 1 } },
      dims: { kind: 'coverage', area: Math.PI * dia * total * 1.1 },
      layer: 'hvac',
    });
  }
  parts[0] = { ...parts[0]!, fastening: { rules } as never };

  const size = p.size as DuctSize;
  const cap = ductCapacity(size, p.style);
  // an exhaust duct is limited by its fan, not by friction
  if (p.system !== 'exhaust' && p.cfm > cap)
    diagnostics.push({
      severity: 'warning',
      code: 'DUCT_TOO_SMALL',
      message: `A ${p.size}" ${p.style} duct carries about ${Math.round(cap)} CFM and this one has ${Math.round(p.cfm)}: use a larger duct (it will be noisy and starve the room)`,
    });
  if (p.style === 'flex' && total > 15 * FT)
    diagnostics.push({
      severity: 'info',
      code: 'DUCT_FLEX_LONG',
      message: `${(total / FT).toFixed(0)} ft of flex duct: keep it under 15 ft and pulled straight, or use metal`,
    });
  if (p.system === 'exhaust' && p.style === 'flex')
    diagnostics.push({
      severity: 'warning',
      code: 'DUCT_EXHAUST_FLEX',
      message: 'A range hood or dryer exhaust must be smooth rigid metal duct, not flex',
    });
  return { parts, diagnostics };
}

export const ductRunDefinition: AssemblyDefinition<DuctRunParams> = {
  type: 'ductRun',
  version: 1,
  paramsSchema: DuctRunParams as z.ZodType<DuctRunParams, unknown>,
  migrations: [],
  defaults: () => DuctRunParams.parse({}),
  generate: generateDuctRun,
  footprint: (p) => boundsOf(p.points),
};

function boundsOf(points: ReadonlyArray<{ x: number; y: number }>) {
  const xs = points.map((q) => q.x);
  const ys = points.map((q) => q.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return {
    outer: [
      { x: x0, y: y0 },
      { x: x1 + 1, y: y0 },
      { x: x1 + 1, y: y1 + 1 },
      { x: x0, y: y1 + 1 },
    ],
  };
}
