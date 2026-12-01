import { quatFromBasis, type Diagnostic, type PartDims } from '@homecad/core';
import { fillSheets } from '../lib/fill';
import { layoutOnCenter, placeLinear } from '../lib/layout';
import { TRUSS_TYPES, trussMembers } from '../lib/truss';
import { Kit, shade } from '../furnishing/kit';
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
      /** Built from rafters and a ridge, or from factory trusses (gable and shed roofs). */
      system: z.enum(['rafters', 'trusses']).default('rafters'),
      /** The kind of truss (a shed roof always takes a mono truss). */
      trussType: z.enum(TRUSS_TYPES).default('fink'),
      /** The lumber the trusses are drawn with. */
      trussLumber: z.string().default('lumber.spf.2x4'),
      /** Centre to centre, mm (24 in is usual). */
      trussSpacing: z.number().positive().default(609.6),
    })
    .default({
      rafterItem: 'lumber.spf.2x8',
      spacing: 406.4,
      ridgeItem: 'lumber.spf.2x10',
      ceilingJoists: null,
      collarTies: false,
      system: 'rafters',
      trussType: 'fink',
      trussLumber: 'lumber.spf.2x4',
      trussSpacing: 609.6,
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
  /** Ice and water membrane along the eaves, from the edge to 24 in inside the warm wall, in as many courses as that takes. */
  iceShield: z
    .object({
      item: z.string().default('roofing.icewater.membrane'),
      /** Width of one course of the roll. */
      courseWidth: z.number().positive().default(914.4),
      /** How far inside the inner face of the wall it must reach (the code says 24 in). */
      insideWall: z
        .number()
        .min(0)
        .default(24 * IN),
    })
    .nullable()
    .default({ item: 'roofing.icewater.membrane', courseWidth: 914.4, insideWall: 24 * IN }),
  /** Attic air: a ridge vent the length of the ridge (less a foot at each end) and any box vents, counted from the attic area. */
  ventilation: z
    .object({
      ridgeVent: z.string().nullable().default('hardware.vent.ridge-4ft'),
      boxVentItem: z.string().default('hardware.vent.box-roof'),
      /** Box vents on the roof; with no ridge vent, 0 means "as many as the attic needs". */
      boxVents: z.number().int().min(0).default(0),
    })
    .default({
      ridgeVent: 'hardware.vent.ridge-4ft',
      boxVentItem: 'hardware.vent.box-roof',
      boxVents: 0,
    }),
  /** Flashing where the roof meets things: a wall running up the slope, pipes through it. */
  flashing: z
    .object({
      /** Length of wall that meets the roof, mm (a step flashing for every course along it). */
      stepLength: z.number().min(0).default(0),
      stepItem: z.string().default('hardware.flashing.step-4x4x8'),
      pipeBoots: z.number().int().min(0).default(0),
      bootItem: z.string().default('hardware.flashing.pipe-boot'),
    })
    .default({
      stepLength: 0,
      stepItem: 'hardware.flashing.step-4x4x8',
      pipeBoots: 0,
      bootItem: 'hardware.flashing.pipe-boot',
    }),
  /** Nails and sealant for the covering. */
  fixings: z
    .object({
      shingleNail: z.string().nullable().default('fastener.nail.roofing-1_25in'),
      capNail: z.string().nullable().default('fastener.nail.cap-1in'),
      cement: z.string().nullable().default('roofing.cement.tube'),
    })
    .default({
      shingleNail: 'fastener.nail.roofing-1_25in',
      capNail: 'fastener.nail.cap-1in',
      cement: 'roofing.cement.tube',
    }),
  /** Studs and sheathing in the triangle of wall under each gable end. */
  gableEnds: z.boolean().default(true),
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
  // trusses: the top chord is the lumber the truss is drawn with
  const trussMode = p.framing.system === 'trusses' && p.form !== 'hip';
  const [rw] = profileSize(item(trussMode ? p.framing.trussLumber : p.framing.rafterItem));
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
    for (const r of trussMode ? [] : pl.rafters) {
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
  if (p.form === 'gable' && !trussMode) {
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

  // ── gable ends: studs up to the rafters or the end truss, and sheathing over them ──
  if (p.form === 'gable' && p.gableEnds && ctx.mode === 'full' && ctx.lod !== 'massing') {
    const stud = 'lumber.spf.2x4';
    const [sw, st] = profileSize(item(stud));
    const under = (y: number): number => zPlane(Math.min(y, D - y)) - rw / cos;
    const sheet = item(p.sheathing.item)?.sheet;
    for (const [end, x] of [
      ['w', 0],
      ['e', W],
    ] as const) {
      const sgn = end === 'w' ? 1 : -1;
      layoutOnCenter(D, 406.4).forEach((y, i) => {
        if (y < sw / 2 || y > D - sw / 2) return;
        const top = under(y);
        if (top < 50) return;
        parts.push({
          roleKey: `gableStuds/${end}/${i}`,
          catalogItemId: stud,
          transform: placeLinear(
            { x: x + (sgn * st) / 2, y, z: 0 },
            { x: x + (sgn * st) / 2, y, z: top },
            { roll: Math.PI / 2 },
          ).transform,
          dims: { kind: 'linear', length: top },
          layer: 'framing',
        });
      });
      if (sheet) {
        // the triangle above the plate, in the end plane: x along the span, y up
        const peak = zPlane(D / 2);
        const tri: Polygon = {
          outer: [
            { x: -eave * 0, y: 0 },
            { x: D, y: 0 },
            { x: D / 2, y: peak },
          ],
        };
        for (const c of fillSheets(
          tri,
          { width: sheet.length, length: sheet.width },
          { stagger: true, origin: { x: 0, y: 0 } },
        )) {
          parts.push({
            roleKey: `gableSheathing/${end}/${c.row}/${c.col}`,
            catalogItemId: p.sheathing.item,
            transform: {
              position: { x: end === 'w' ? -sheet.thickness : W, y: 0, z: 0 },
              rotation: quatFromBasis(
                { x: 0, y: 1, z: 0 },
                { x: 0, y: 0, z: 1 },
                { x: 1, y: 0, z: 0 },
              ),
            },
            dims: {
              kind: 'sheet',
              grainAngle: 0, // the sheet's long side runs along the span, like the roof sheets
              outline: { outer: c.outline.outer.map((q) => ({ x: q.x, y: q.y })) },
            },
            fastening: {
              rules: [{ catalogItemId: 'fastener.nail.common-8d', pattern: 'perSqFt', value: 2.2 }],
            } as never,
            layer: 'sheathing',
          });
        }
      }
    }
  }

  // ── trusses: factory trusses at their spacing, each counted by its span and drawn from its chords and webs ──
  if (p.framing.system === 'trusses' && p.form === 'hip')
    diagnostics.push({
      severity: 'info',
      code: 'ROOF_TRUSS_HIP',
      message:
        'A hip roof is framed with rafters here: hip trusses need girders and jacks that are not drawn yet',
    });
  if (trussMode) {
    const type = p.form === 'shed' ? 'mono' : p.framing.trussType;
    const countItem = `engineered.truss.roof-${type}`;
    const lum = p.framing.trussLumber;
    const [chordDepth, chordThick] = profileSize(item(lum));
    const members = trussMembers({
      type,
      span: D,
      pitch: p.pitch,
      chord: chordDepth,
      overhang: eave,
    });
    const xs = layoutOnCenter(W, p.framing.trussSpacing);
    if (type === 'king' && D > 7315)
      diagnostics.push({
        severity: 'warning',
        code: 'TRUSS_KING_TOO_WIDE',
        message: `A king-post truss is for spans under about 24 ft: this one is ${(D / 304.8).toFixed(0)} ft. Use a fink or howe truss`,
      });
    if (D > 12192)
      diagnostics.push({
        severity: 'warning',
        code: 'TRUSS_SPAN',
        message: `${(D / 304.8).toFixed(0)} ft is longer than a truss is shipped in one piece: split the span with a bearing wall or use a girder`,
      });
    diagnostics.push({
      severity: 'info',
      code: 'TRUSS_ENGINEERED',
      message:
        'Trusses are engineered and supplied by the manufacturer for the loads here: send them the plan and snow and wind loads for their drawings',
    });
    const wood = ctx.catalog.get(lum)?.appearance?.color ?? '#d9b98a';
    xs.forEach((x, n) => {
      parts.push({
        roleKey: `truss/${n}`,
        catalogItemId: countItem,
        transform: placeLinear({ x, y: 0, z: 0 }, { x, y: D, z: 0 }).transform,
        dims: { kind: 'linear', length: D },
        layer: 'framing',
        fastening: {
          rules: [{ catalogItemId: 'hardware.hurricane-tie', pattern: 'count', value: 2 }],
        } as never,
      });
      if (ctx.lod === 'massing') return;
      const kit = new Kit();
      members.forEach((mb, i) =>
        kit.bar(
          `truss-${mb.role}`,
          'wood',
          i % 2 ? shade(wood, 0.95) : wood,
          { x, y: mb.a.y, z: mb.a.z },
          { x, y: mb.b.y, z: mb.b.z },
          chordDepth,
          chordThick,
        ),
      );
      kit.parts.forEach((q, i) =>
        parts.push({ ...q, roleKey: q.roleKey.replace('display/', `display/${n}/`) + `.${i}` }),
      );
    });
    // lateral bracing along the bottom chords, in rows at the web points
    if (ctx.lod !== 'massing' && xs.length > 2)
      for (const [k, y] of [D / 3, (2 * D) / 3].entries())
        parts.push({
          roleKey: `bracing/${k}`,
          catalogItemId: lum,
          transform: placeLinear(
            { x: 0, y, z: chordDepth + chordThick / 2 },
            { x: W, y, z: chordDepth + chordThick / 2 },
            { roll: Math.PI / 2 },
          ).transform,
          dims: { kind: 'linear', length: W },
          layer: 'framing',
        });
  }

  // ── ceiling joists and collar ties ──
  if (p.framing.ceilingJoists && ctx.mode === 'full' && !trussMode) {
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
  if (p.framing.collarTies && p.form === 'gable' && ctx.mode === 'full' && !trussMode) {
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
  /** A count of nails or tubes charged to a covering part (the rule is a plain count, so it needs no size). */
  const fixCounts = new Map<
    string,
    Array<{ catalogItemId: string; pattern: 'count'; value: number }>
  >();
  const fix = (roleKey: string, itemId: string, n: number): void => {
    const list = fixCounts.get(roleKey) ?? [];
    list.push({ catalogItemId: itemId, pattern: 'count', value: n });
    fixCounts.set(roleKey, list);
  };
  const cover = (roleKey: string, itemId: string, area: number): void => {
    parts.push({
      roleKey,
      catalogItemId: itemId,
      transform: { position: zero, rotation: flat },
      dims: { kind: 'coverage', area },
      layer: 'roofing',
      ...(fixCounts.has(roleKey) ? { fastening: { rules: fixCounts.get(roleKey) } as never } : {}),
    });
  };
  const SQFT = 304.8 * 304.8;
  const sqft = slopeArea / SQFT;
  const squares = sqft / 100;
  // underlayment is held with plastic-cap nails (about one a square foot); shingles take four nails each, about 2.6 a square foot;
  // cement goes on the edges, vents and flashing: a tube for every couple of squares and one for each pipe boot
  if (p.underlayment) {
    if (p.fixings.capNail) fix('underlayment', p.fixings.capNail, Math.ceil(sqft * 1.0));
    cover('underlayment', p.underlayment.item, slopeArea);
  }
  if (p.fixings.shingleNail) fix('roofing', p.fixings.shingleNail, Math.ceil(sqft * 2.6));
  if (p.fixings.cement)
    fix('roofing', p.fixings.cement, Math.max(2, Math.ceil(squares / 2)) + p.flashing.pipeBoots);
  // step flashing: one piece for every shingle course along a wall that meets the roof (5-5/8 in of exposure up the slope)
  if (p.flashing.stepLength > 0)
    fix('roofing', p.flashing.stepItem, Math.ceil(p.flashing.stepLength / cos / (5.625 * IN)));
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

  // ── ice and water shield along the eaves ──
  if (p.iceShield && eaveLength > 0) {
    // from the edge of the roof to 24 in inside the wall, measured up the slope
    const need = (eave + p.iceShield.insideWall) / cos;
    const courses = Math.max(1, Math.ceil(need / p.iceShield.courseWidth - 1e-9));
    cover('iceShield', p.iceShield.item, eaveLength * courses * p.iceShield.courseWidth);
    if (courses > 1)
      diagnostics.push({
        severity: 'info',
        code: 'ROOF_ICE_SHIELD_COURSES',
        message: `The ice and water shield takes ${courses} courses up the eaves to reach 24 in inside the wall`,
      });
  }

  // ── attic air: ridge vent along the ridge, box vents otherwise ──
  const ridgeLine =
    p.form === 'gable'
      ? { a: { x: -rake, y: halfD }, b: { x: W + rake, y: halfD }, d: halfD }
      : p.form === 'hip'
        ? {
            a: { x: Math.min(halfD, W / 2), y: halfD },
            b: { x: W - Math.min(halfD, W / 2), y: halfD },
            d: Math.min(halfD, W / 2),
          }
        : null;
  const vents = p.ventilation;
  let ventArea = 0; // free vent area, mm²: NFVA of 18 sq in per box vent, 18 sq in per foot of ridge vent
  if (ridgeLine && vents.ridgeVent && ctx.lod !== 'massing') {
    const ventItem = item(vents.ridgeVent);
    const pieceLen = ventItem?.unit?.size.y ?? 1219.2;
    const len =
      Math.hypot(ridgeLine.b.x - ridgeLine.a.x, ridgeLine.b.y - ridgeLine.a.y) - 2 * 304.8;
    if (len > pieceLen / 2) {
      const n = Math.ceil(len / pieceLen);
      const z = zPlane(ridgeLine.d) + (item(p.sheathing.item)?.sheet?.thickness ?? 11) + 8;
      const x0 = (ridgeLine.a.x + ridgeLine.b.x) / 2 - (n * pieceLen) / 2;
      for (let i = 0; i < n; i++)
        parts.push({
          roleKey: `ridgeVent/${i}`,
          catalogItemId: vents.ridgeVent,
          transform: {
            position: { x: x0 + (i + 0.5) * pieceLen, y: ridgeLine.a.y, z },
            rotation: { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }, // long side along x
          },
          dims: { kind: 'unit' },
          layer: 'roofing',
        });
      ventArea += (len / 304.8) * 18 * 645.16;
    }
  }
  // 1 sq ft of free vent per 150 sq ft of attic, half of it high up on the roof (the rest is the soffit, which this roof does not draw)
  const atticSqFt = (W * D) / (304.8 * 304.8);
  const needVent = (atticSqFt / 300) * 144 * 645.16; // mm²: a sq ft of free area is 144 sq in
  let boxN = vents.boxVents;
  if (boxN === 0 && !(ridgeLine && vents.ridgeVent)) boxN = Math.ceil(needVent / (50 * 645.16));
  if (boxN > 0 && ctx.lod !== 'massing') {
    // spread along the upper third of the main plane, a little under the ridge
    const pl = planes[0]!;
    const span = Math.max(1, W - 1200);
    const e3 = { x: pl.edge.x, y: pl.edge.y, z: 0 };
    const u3 = { x: pl.up.x * cos, y: pl.up.y * cos, z: sin };
    const n3 = {
      x: e3.y * u3.z - e3.z * u3.y,
      y: e3.z * u3.x - e3.x * u3.z,
      z: e3.x * u3.y - e3.y * u3.x,
    };
    for (let i = 0; i < boxN; i++) {
      const s = 600 + (span * (i + 0.5)) / boxN;
      const d = (pl.rafters[0]?.run ?? halfD) * 0.8;
      parts.push({
        roleKey: `boxVent/${i}`,
        catalogItemId: vents.boxVentItem,
        transform: {
          position: point(pl, s, d, (item(p.sheathing.item)?.sheet?.thickness ?? 11) + 8),
          rotation: quatFromBasis(e3, u3, n3),
        },
        dims: { kind: 'unit' },
        layer: 'roofing',
      });
    }
    ventArea += boxN * 50 * 645.16;
  }
  if (ventArea < needVent - 1)
    diagnostics.push({
      severity: 'warning',
      code: 'ROOF_NEEDS_VENTILATION',
      message: `The attic wants ${Math.ceil(needVent / 645.16)} sq in of vent open area high up (1 sq ft per 300 sq ft of attic, with the same again in the soffit) and this roof gives ${Math.round(ventArea / 645.16)}. Add ridge or box vents`,
    });

  // ── flashing: step flashing up a wall, pipe boots ──
  const fl = p.flashing;
  for (let i = 0; i < fl.pipeBoots; i++)
    parts.push({
      roleKey: `pipeBoot/${i}`,
      catalogItemId: fl.bootItem,
      transform: {
        position: { x: W / 2 + 600 * i, y: halfD / 2, z: zPlane(halfD / 2) + 20 },
        rotation: flat,
      },
      dims: { kind: 'unit' },
      layer: 'roofing',
    });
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
