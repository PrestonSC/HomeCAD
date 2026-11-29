import { quatFromBasis, type Diagnostic, type PartDims } from '@homecad/core';
import { fillSheets } from '../lib/fill';
import { layoutOnCenter, placeLinear } from '../lib/layout';
import { longestStock, profileSize, splitRun } from '../lib/stock';
import { z } from 'zod';
import type { AssemblyDefinition, GeneratedPart, GenContext, GenResult } from '../types';
import type { Polygon } from '@homecad/geometry';

const IN = 25.4;

/**
 * A rafter-framed roof over a rectangle of plates. Frame: x from 0 to `width`, y from 0 to `depth`, z = 0 is the top of the plates.
 * The ridge (gable and hip) runs along x: turn the assembly to put it the other way.
 */
export const RoofParams = z.object({
  form: z.enum(['gable', 'shed', 'hip']).default('gable'),
  width: z
    .number()
    .positive()
    .default(30 * 304.8),
  depth: z
    .number()
    .positive()
    .default(24 * 304.8),
  /** Rise in 12 of run. */
  pitch: z.number().min(0).max(24).default(6),
  overhang: z
    .object({
      eave: z
        .number()
        .min(0)
        .default(12 * IN),
      rake: z
        .number()
        .min(0)
        .default(12 * IN),
    })
    .default({ eave: 12 * IN, rake: 12 * IN }),
  framing: z
    .object({
      rafterItem: z.string().default('lumber.spf.2x8'),
      spacing: z.number().positive().default(406.4),
      ridgeItem: z.string().default('lumber.spf.2x10'),
      /** Joists across the building at the plates (they tie the walls and carry the ceiling). */
      ceilingJoists: z.string().nullable().default(null),
      collarTies: z.boolean().default(false),
    })
    .default({
      rafterItem: 'lumber.spf.2x8',
      spacing: 406.4,
      ridgeItem: 'lumber.spf.2x10',
      ceilingJoists: null,
      collarTies: false,
    }),
  sheathing: z
    .object({ item: z.string().default('sheet.osb.7_16') })
    .default({ item: 'sheet.osb.7_16' }),
  underlayment: z
    .object({ item: z.string().default('roofing.felt.15lb') })
    .nullable()
    .default({ item: 'roofing.felt.15lb' }),
  roofing: z
    .object({
      item: z.string().default('roofing.shingle.architectural'),
      starter: z.string().nullable().default('roofing.shingle.starter'),
      ridgeCap: z.string().nullable().default('roofing.shingle.ridge-cap'),
    })
    .default({
      item: 'roofing.shingle.architectural',
      starter: 'roofing.shingle.starter',
      ridgeCap: 'roofing.shingle.ridge-cap',
    }),
  dripEdge: z.string().nullable().default('roofing.drip-edge.aluminum'),
  fascia: z.object({ item: z.string() }).nullable().default({ item: 'trim.fascia.composite-1x8' }),
});
export type RoofParams = z.infer<typeof RoofParams>;

type P2 = { x: number; y: number };

interface Plane {
  readonly name: string;
  /** A point on the plate line, where the roof plane is at its starting height, and the unit direction along it. */
  readonly origin: P2;
  readonly edge: P2;
  /** Up the slope, in plan. */
  readonly up: P2;
  /** The plane's outline in plan, with what each edge is. */
  readonly ring: ReadonlyArray<{
    readonly at: P2;
    readonly kind: 'eave' | 'rake' | 'ridge' | 'hip';
  }>;
  /** Rafters: where they stand along the edge, how long they run up the slope from the plate line (plan distance). */
  readonly rafters: ReadonlyArray<{
    readonly s: number;
    readonly run: number;
    readonly key: string;
  }>;
}

/**
 * Role keys: `rafters/<plane>/<n>` (`n` the grid number along the plane's edge), `ridge`, `hips/<k>`, `ceilingJoists/<n>`, `collars/<plane>/<n>`,
 * `sheathing/<plane>/<row>/<col>`, `underlayment`, `roofing`, `starter`, `ridgeCap`, `dripEdge/<plane>/<edge>/<i>`, `fascia/<plane>/<i>`.
 */
export function generateRoof(p: RoofParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const item = (id: string) => ctx.catalog.get(id);
  const { width: W, depth: D } = p;
  const { eave, rake } = p.overhang;
  const alpha = Math.atan(p.pitch / 12);
  const tan = Math.tan(alpha);
  const cos = Math.cos(alpha);
  const sin = Math.sin(alpha);
  const [rw] = profileSize(item(p.framing.rafterItem));
  const heel = rw / cos; // the plane's height above the plate line where the rafter sits on the plate
  const zPlane = (d: number): number => heel + tan * d; // d: plan distance up the slope from the plate line
  if (p.form === 'hip' && W < D)
    diagnostics.push({
      severity: 'error',
      code: 'ROOF_HIP_NEEDS_LENGTH',
      message: 'A hip roof needs the building longer along x than across: turn the roof',
    });
  if (alpha < Math.atan(2 / 12) - 1e-6)
    diagnostics.push({
      severity: 'warning',
      code: 'ROOF_LOW_SLOPE',
      message:
        'Asphalt shingles are not allowed under 2:12 and need special underlayment under 4:12',
    });
  else if (alpha < Math.atan(4 / 12) - 1e-6 && p.roofing.item.includes('shingle'))
    diagnostics.push({
      severity: 'info',
      code: 'ROOF_LOW_SLOPE_UNDERLAY',
      message:
        'Shingles on a pitch under 4:12 need double underlayment or an ice and water membrane',
    });
  diagnostics.push({
    severity: 'info',
    code: 'ROOF_SPAN_UNCHECKED',
    message: 'Rafter sizes are not checked against a span table yet',
  });

  /** The height of the roof surface above a point in plan: the pitch times how far in from the nearest eave line. */
  const heightAt = (x: number, y: number): number => {
    const d =
      p.form === 'shed'
        ? y
        : p.form === 'gable'
          ? Math.min(y, D - y)
          : Math.min(x, y, W - x, D - y);
    return zPlane(d);
  };
  const grid = (length: number): number[] => layoutOnCenter(length, p.framing.spacing);
  const key = (s: number): string => String(Math.round(s / p.framing.spacing));

  // ── the planes: each with its edge, the way up it, its outline and its rafters ──
  const planes: Plane[] = [];
  const halfD = D / 2;
  if (p.form === 'shed') {
    planes.push({
      name: 'main',
      origin: { x: 0, y: 0 },
      edge: { x: 1, y: 0 },
      up: { x: 0, y: 1 },
      ring: [
        { at: { x: -rake, y: -eave }, kind: 'eave' },
        { at: { x: W + rake, y: -eave }, kind: 'eave' },
        { at: { x: W + rake, y: D }, kind: 'rake' },
        { at: { x: -rake, y: D }, kind: 'ridge' },
      ],
      rafters: grid(W).map((s) => ({ s, run: D, key: key(s) })),
    });
  } else if (p.form === 'gable') {
    planes.push(
      {
        name: 'south',
        origin: { x: 0, y: 0 },
        edge: { x: 1, y: 0 },
        up: { x: 0, y: 1 },
        ring: [
          { at: { x: -rake, y: -eave }, kind: 'eave' },
          { at: { x: W + rake, y: -eave }, kind: 'rake' },
          { at: { x: W + rake, y: halfD }, kind: 'ridge' },
          { at: { x: -rake, y: halfD }, kind: 'rake' },
        ],
        rafters: grid(W).map((s) => ({ s, run: halfD, key: key(s) })),
      },
      {
        name: 'north',
        origin: { x: W, y: D },
        edge: { x: -1, y: 0 },
        up: { x: 0, y: -1 },
        ring: [
          { at: { x: W + rake, y: D + eave }, kind: 'eave' },
          { at: { x: -rake, y: D + eave }, kind: 'rake' },
          { at: { x: -rake, y: halfD }, kind: 'ridge' },
          { at: { x: W + rake, y: halfD }, kind: 'rake' },
        ],
        rafters: grid(W).map((s) => ({ s, run: halfD, key: key(s) })),
      },
    );
  } else {
    const r = Math.min(halfD, W / 2);
    const jack = (s: number, length: number): number => Math.max(0, Math.min(s, length - s, r));
    planes.push(
      {
        name: 'south',
        origin: { x: 0, y: 0 },
        edge: { x: 1, y: 0 },
        up: { x: 0, y: 1 },
        ring: [
          { at: { x: -eave, y: -eave }, kind: 'eave' },
          { at: { x: W + eave, y: -eave }, kind: 'hip' },
          { at: { x: W - r, y: r }, kind: 'ridge' },
          { at: { x: r, y: r }, kind: 'hip' },
        ],
        rafters: grid(W).map((s) => ({ s, run: jack(s, W), key: key(s) })),
      },
      {
        name: 'east',
        origin: { x: W, y: 0 },
        edge: { x: 0, y: 1 },
        up: { x: -1, y: 0 },
        ring: [
          { at: { x: W + eave, y: -eave }, kind: 'eave' },
          { at: { x: W + eave, y: D + eave }, kind: 'hip' },
          { at: { x: W - r, y: D - r }, kind: 'hip' },
          { at: { x: W - r, y: r }, kind: 'hip' },
        ],
        rafters: grid(D).map((s) => ({ s, run: jack(s, D), key: key(s) })),
      },
      {
        name: 'north',
        origin: { x: W, y: D },
        edge: { x: -1, y: 0 },
        up: { x: 0, y: -1 },
        ring: [
          { at: { x: W + eave, y: D + eave }, kind: 'eave' },
          { at: { x: -eave, y: D + eave }, kind: 'hip' },
          { at: { x: r, y: D - r }, kind: 'ridge' },
          { at: { x: W - r, y: D - r }, kind: 'hip' },
        ],
        rafters: grid(W).map((s) => ({ s, run: jack(s, W), key: key(s) })),
      },
      {
        name: 'west',
        origin: { x: 0, y: D },
        edge: { x: 0, y: -1 },
        up: { x: 1, y: 0 },
        ring: [
          { at: { x: -eave, y: D + eave }, kind: 'eave' },
          { at: { x: -eave, y: -eave }, kind: 'hip' },
          { at: { x: r, y: r }, kind: 'hip' },
          { at: { x: r, y: D - r }, kind: 'hip' },
        ],
        rafters: grid(D).map((s) => ({ s, run: jack(s, D), key: key(s) })),
      },
    );
  }

  const point = (pl: Plane, s: number, d: number, dz = 0) => ({
    x: pl.origin.x + pl.edge.x * s + pl.up.x * d,
    y: pl.origin.y + pl.edge.y * s + pl.up.y * d,
    z: zPlane(d) + dz,
  });
  /** A point along an edge of a plane's outline, at the height of the roof plane there. */
  const edgePoint = (a: P2, b: P2, t: number, dz = 0) => {
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    return { x, y, z: heightAt(x, y) + dz };
  };
  const maxRafter = longestStock(item(p.framing.rafterItem));
  const lowerBy = rw / 2 / cos; // the board's centre line is half its depth below the roof plane, measured square to it

  // ── rafters ──
  for (const pl of planes)
    for (const r of pl.rafters) {
      if (r.run < 1 && p.form === 'hip') continue;
      const a = point(pl, r.s, -eave, -lowerBy);
      const b = point(pl, r.s, r.run, -lowerBy);
      const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      if (len > maxRafter + 1)
        diagnostics.push({
          severity: 'error',
          code: 'ROOF_RAFTER_TOO_LONG',
          message: `Rafters are ${Math.round(len / IN)}" long and ${p.framing.rafterItem} does not come that long: add a purlin or use trusses`,
        });
      parts.push({
        roleKey: `rafters/${pl.name}/${r.key}`,
        catalogItemId: p.framing.rafterItem,
        transform: placeLinear(a, b, { roll: Math.PI / 2 }).transform,
        dims: { kind: 'linear', length: len },
        layer: 'framing',
      });
    }

  // ── ridge and hips ──
  const [rdw] = profileSize(item(p.framing.ridgeItem));
  const ridgeTop = zPlane(halfD);
  if (p.form === 'gable') {
    const a = { x: -rake, y: halfD, z: ridgeTop - rdw / 2 };
    const b = { x: W + rake, y: halfD, z: ridgeTop - rdw / 2 };
    splitRun(W + 2 * rake, longestStock(item(p.framing.ridgeItem)), 0).forEach(([s, e], i) =>
      parts.push({
        roleKey: i === 0 && e - s >= W + 2 * rake - 1 ? 'ridge' : `ridge/${i}`,
        catalogItemId: p.framing.ridgeItem,
        transform: placeLinear({ ...a, x: a.x + s }, { ...b, x: a.x + e }, { roll: Math.PI / 2 })
          .transform,
        dims: { kind: 'linear', length: e - s },
        layer: 'framing',
      }),
    );
  } else if (p.form === 'hip') {
    const r = Math.min(halfD, W / 2);
    if (W - 2 * r > 1)
      parts.push({
        roleKey: 'ridge',
        catalogItemId: p.framing.ridgeItem,
        transform: placeLinear(
          { x: r, y: halfD, z: zPlane(r) - rdw / 2 },
          { x: W - r, y: halfD, z: zPlane(r) - rdw / 2 },
          { roll: Math.PI / 2 },
        ).transform,
        dims: { kind: 'linear', length: W - 2 * r },
        layer: 'framing',
      });
    const corners: Array<[P2, P2]> = [
      [
        { x: -eave, y: -eave },
        { x: r, y: r },
      ],
      [
        { x: W + eave, y: -eave },
        { x: W - r, y: r },
      ],
      [
        { x: W + eave, y: D + eave },
        { x: W - r, y: D - r },
      ],
      [
        { x: -eave, y: D + eave },
        { x: r, y: D - r },
      ],
    ];
    corners.forEach(([from, to], k) => {
      // a hip rises along the diagonal at the same pitch measured square to the eave
      const dFrom = -eave;
      const dTo = r;
      parts.push({
        roleKey: `hips/${k}`,
        catalogItemId: p.framing.rafterItem,
        transform: placeLinear(
          { x: from.x, y: from.y, z: zPlane(dFrom) - lowerBy },
          { x: to.x, y: to.y, z: zPlane(dTo) - lowerBy },
          { roll: Math.PI / 2 },
        ).transform,
        dims: {
          kind: 'linear',
          length: Math.hypot(to.x - from.x, to.y - from.y, zPlane(dTo) - zPlane(dFrom)),
        },
        layer: 'framing',
      });
    });
  }

  // ── ceiling joists and collar ties ──
  if (p.framing.ceilingJoists && ctx.mode === 'full') {
    const [jw] = profileSize(item(p.framing.ceilingJoists));
    // longer than the lumber: lapped over a bearing wall in the middle
    const max = longestStock(item(p.framing.ceilingJoists));
    grid(W).forEach((x, n) =>
      splitRun(D, max, 600).forEach(([a, b], k, all) =>
        parts.push({
          roleKey: all.length > 1 ? `ceilingJoists/${n}/${k}` : `ceilingJoists/${n}`,
          catalogItemId: p.framing.ceilingJoists!,
          transform: placeLinear(
            { x, y: a, z: jw / 2 },
            { x, y: b, z: jw / 2 },
            { roll: Math.PI / 2 },
          ).transform,
          dims: { kind: 'linear', length: b - a },
          layer: 'framing',
        }),
      ),
    );
  }
  if (p.framing.collarTies && p.form === 'gable' && ctx.mode === 'full') {
    const dTie = halfD * (2 / 3);
    const zTie = zPlane(dTie) - lowerBy;
    grid(W).forEach((x, n) => {
      if (n % 2) return;
      parts.push({
        roleKey: `collars/${n}`,
        catalogItemId: p.framing.rafterItem,
        transform: placeLinear({ x, y: halfD - dTie, z: zTie }, { x, y: halfD + dTie, z: zTie })
          .transform,
        dims: { kind: 'linear', length: 2 * dTie },
        layer: 'framing',
      });
    });
  }

  // ── the surface: sheathing, underlayment, roofing ──
  const sheet = item(p.sheathing.item)?.sheet;
  let slopeArea = 0;
  for (const pl of planes) {
    const sT = (q: P2) => ({
      x: (q.x - pl.origin.x) * pl.edge.x + (q.y - pl.origin.y) * pl.edge.y,
      y: ((q.x - pl.origin.x) * pl.up.x + (q.y - pl.origin.y) * pl.up.y) / cos,
    });
    const poly: Polygon = { outer: pl.ring.map((v) => sT(v.at)) };
    const area = Math.abs(
      poly.outer.reduce(
        (s, a, i) =>
          s +
          (a.x * poly.outer[(i + 1) % poly.outer.length]!.y -
            poly.outer[(i + 1) % poly.outer.length]!.x * a.y),
        0,
      ) / 2,
    );
    slopeArea += area;
    if (!sheet || ctx.lod === 'massing') continue;
    // the sheet's own x runs along the edge, its y up the slope, its thickness out of the roof
    const e3 = { x: pl.edge.x, y: pl.edge.y, z: 0 };
    const u3 = { x: pl.up.x * cos, y: pl.up.y * cos, z: sin };
    const n3 = {
      x: e3.y * u3.z - e3.z * u3.y,
      y: e3.z * u3.x - e3.x * u3.z,
      z: e3.x * u3.y - e3.y * u3.x,
    };
    const at0 = point(pl, 0, 0);
    // the sheet's long side runs across the rafters (along the edge)
    const minS = Math.min(...poly.outer.map((q) => q.x));
    const minT = Math.min(...poly.outer.map((q) => q.y));
    for (const c of fillSheets(
      poly,
      { width: sheet.length, length: sheet.width },
      { stagger: true, origin: { x: minS, y: minT } },
    )) {
      const dims: PartDims = {
        kind: 'sheet',
        grainAngle: 0, // the sheet's long side, and its grain, run along the edge (its x)
        outline: { outer: c.outline.outer.map((q) => ({ x: q.x, y: q.y })) },
      };
      parts.push({
        roleKey: `sheathing/${pl.name}/${c.row}/${c.col}`,
        catalogItemId: p.sheathing.item,
        transform: { position: at0, rotation: quatFromBasis(e3, u3, n3) },
        dims,
        fastening: {
          rules: [{ catalogItemId: 'fastener.nail.common-8d', pattern: 'perSqFt', value: 2.2 }],
        } as never,
        layer: 'sheathing',
      });
    }
  }
  const zero = { x: 0, y: 0, z: 0 };
  const flat = { x: 0, y: 0, z: 0, w: 1 };
  const cover = (roleKey: string, itemId: string, area: number): void => {
    parts.push({
      roleKey,
      catalogItemId: itemId,
      transform: { position: zero, rotation: flat },
      dims: { kind: 'coverage', area },
      layer: 'roofing',
    });
  };
  if (p.underlayment) cover('underlayment', p.underlayment.item, slopeArea);
  cover('roofing', p.roofing.item, slopeArea);

  // ── edges: eaves, rakes, ridges: starter, ridge cap, drip edge, fascia ──
  let eaveLength = 0;
  let ridgeLength = 0;
  const dripMax = p.dripEdge ? longestStock(item(p.dripEdge)) : 3048;
  const fasciaMax = p.fascia ? longestStock(item(p.fascia.item)) : 3657.6;
  for (const pl of planes)
    pl.ring.forEach((v, i) => {
      const next = pl.ring[(i + 1) % pl.ring.length]!;
      const dx = next.at.x - v.at.x;
      const dy = next.at.y - v.at.y;
      const len = Math.hypot(dx, dy);
      if (v.kind === 'eave') eaveLength += len;
      if (v.kind === 'ridge') ridgeLength += len;
      if (v.kind === 'eave' || v.kind === 'rake') {
        // a rake edge runs up the slope: its true length is longer than its length in plan
        const along = dx * pl.edge.x + dy * pl.edge.y;
        const upward = (dx * pl.up.x + dy * pl.up.y) / cos;
        const trueLen = Math.hypot(along, upward);
        if (p.dripEdge && ctx.lod !== 'massing')
          splitRun(trueLen, dripMax, 76).forEach(([s, e], k) =>
            parts.push({
              roleKey: `dripEdge/${pl.name}/${i}/${k}`,
              catalogItemId: p.dripEdge!,
              transform: placeLinear(
                edgePoint(v.at, next.at, s / trueLen),
                edgePoint(v.at, next.at, e / trueLen),
                { roll: 0 },
              ).transform,
              dims: { kind: 'linear', length: e - s },
              layer: 'roofing',
            }),
          );
      }
      if (v.kind === 'eave' && p.fascia && ctx.lod !== 'massing')
        splitRun(len, fasciaMax, 0).forEach(([s, e], k) =>
          parts.push({
            roleKey: `fascia/${pl.name}/${k}`,
            catalogItemId: p.fascia!.item,
            transform: placeLinear(
              edgePoint(v.at, next.at, s / len, -100),
              edgePoint(v.at, next.at, e / len, -100),
              { roll: Math.PI / 2 },
            ).transform,
            dims: { kind: 'linear', length: e - s },
            layer: 'finish',
          }),
        );
    });
  if (p.roofing.starter) cover('starter', p.roofing.starter, eaveLength);
  // ridge cap runs along the ridge and down every hip
  const hipLength =
    p.form === 'hip'
      ? 4 *
        Math.hypot(
          Math.min(halfD, W / 2) + eave,
          Math.min(halfD, W / 2) + eave,
          tan * (Math.min(halfD, W / 2) + eave) * Math.SQRT2,
        )
      : 0;
  if (p.roofing.ridgeCap)
    cover(
      'ridgeCap',
      p.roofing.ridgeCap,
      (p.form === 'gable' ? W + 2 * rake : ridgeLength) + hipLength,
    );
  return { parts, diagnostics };
}

export const roofDefinition: AssemblyDefinition<RoofParams> = {
  type: 'roof',
  version: 1,
  paramsSchema: RoofParams as z.ZodType<RoofParams, unknown>,
  migrations: [],
  defaults: (ctx) =>
    RoofParams.parse({ framing: { spacing: ctx.settings.defaults.joistSpacing ?? 406.4 } }),
  generate: generateRoof,
  footprint: (p) => ({
    outer: [
      { x: 0, y: 0 },
      { x: p.width, y: 0 },
      { x: p.width, y: p.depth },
      { x: 0, y: p.depth },
    ],
  }),
};
