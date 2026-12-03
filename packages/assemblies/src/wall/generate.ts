import type { Diagnostic, FasteningSpec, PartDims } from '@homecad/core';
import { bounds, difference, intersect, polygonArea, type Polygon } from '@homecad/geometry';
import { z } from 'zod';
import { fillSheets } from '../lib/fill';
import { placeLinear } from '../lib/layout';
import { longestStock, profileSize, splitAtSupports } from '../lib/stock';
import { headerItemFor, OpeningParams } from '../opening/generate';
import { WallBoxParams } from '../wall-box/generate';
import { sheetDetailParts, type Rect } from './sheet-details';
import type {
  AssemblyDefinition,
  GeneratedPart,
  GeneratedSurface,
  GenContext,
  GenResult,
} from '../types';

const STUD_T = 38.1;

// ── printed marks: seven-segment letters and digits, as thin rectangles in the plane of a wall ──
const GLYPH_W = 26;
const GLYPH_H = 48;
const GLYPH_T = 5;
const GLYPH_GAP = 10;
const SEGMENTS: Readonly<Record<string, string>> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  R: 'abfeg',
  '-': 'g',
};
const glyphsWidth = (text: string): number => text.length * (GLYPH_W + GLYPH_GAP) - GLYPH_GAP;
/** The rectangles that print `text`, its bottom-left corner at (x, z). */
function glyphStrokes(text: string, x: number, z: number): Polygon[] {
  const w = GLYPH_W;
  const h = GLYPH_H;
  const t = GLYPH_T;
  const seg: Record<string, [number, number, number, number]> = {
    a: [0, h - t, w, h],
    d: [0, 0, w, t],
    g: [0, h / 2 - t / 2, w, h / 2 + t / 2],
    f: [0, h / 2, t, h],
    e: [0, 0, t, h / 2],
    b: [w - t, h / 2, w, h],
    c: [w - t, 0, w, h / 2],
  };
  const out: Polygon[] = [];
  [...text].forEach((ch, i) => {
    const ox = x + i * (w + GLYPH_GAP);
    const keys = SEGMENTS[ch] ?? '';
    for (const k of keys) {
      const [x0, z0, x1, z1] = seg[k]!;
      out.push({
        outer: [
          { x: ox + x0, y: z + z0 },
          { x: ox + x1, y: z + z0 },
          { x: ox + x1, y: z + z1 },
          { x: ox + x0, y: z + z1 },
        ],
      });
    }
    // the leg of an R
    if (ch === 'R')
      out.push({
        outer: [
          { x: ox + w - t, y: z },
          { x: ox + w, y: z },
          { x: ox + w, y: z + h * 0.3 },
          { x: ox + w - t, y: z + h * 0.3 },
        ],
      });
  });
  return out;
}

/**
 * How many jack (trimmer) studs carry each end of a header: one up to 4 ft, two up to 8 ft, three above that. (From memory of the code's
 * table, not checked against a copy: the sizes are the usual ones for a bearing wall.)
 */
const jackCount = (roughWidth: number): number =>
  roughWidth <= 4 * 304.8 + 1 ? 1 : roughWidth <= 8 * 304.8 + 1 ? 2 : 3;
const RX = Math.SQRT1_2;
/** A turn of +90° about x: a sheet's own x, y and thickness become the wall's x, up and (toward the exterior) -y. */
const STAND_UP = { x: RX, y: 0, z: 0, w: RX };

const End = z.object({
  kind: z.enum(['free', 'through', 'butt']).default('free'),
  style: z.enum(['three-stud', 'california', 'ladder']).default('three-stud'),
  /** The wall this end meets: how far this wall runs past, or stops short of, its end point depends on that wall's thickness, not its own. */
  meets: z.string().optional(),
});

const Layer = z.object({
  kind: z.enum(['sheathing', 'drywall', 'insulation', 'wrb', 'siding', 'finish']),
  item: z.string(),
  side: z.enum(['exterior', 'interior']),
  orientation: z.enum(['vertical', 'horizontal']).default('vertical'),
  /** Joints between rows offset by half a sheet. Unset: on for sheets laid horizontally (where the rows run the length of the wall), off for vertical ones. */
  stagger: z.boolean().optional(),
  /** The colour it is drawn in (insulation, house wrap, siding); the catalog item's own when not given. */
  color: z.string().optional(),
  /** Insulation: the paper or foil on the room side, with the R-value printed on it. Unset: kraft paper on fiberglass batts, none on the rest. */
  facing: z.enum(['none', 'kraft', 'foil']).optional(),
  /** Siding: how much of each board shows, mm; by the product when not given. */
  exposure: z.number().positive().optional(),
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
  /** Tape over the seams of the sheathing (ZIP System tape): off until asked for. */
  sheathingTape: z.string().nullable().default(null),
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

/** ZIP System tape is 3-3/4 in wide. */
const ZIP_TAPE_WIDTH = 95.25;

const sheetFasteners: Record<string, FasteningSpec> = {
  sheathing: {
    rules: [{ catalogItemId: 'fastener.nail.common-8d', pattern: 'perSqFt', value: 2.2 }],
  } as FasteningSpec,
  /** GA-216: 8 in on the edges, 16 in in the field is about 1.4 screws a square foot. */
  drywall: {
    rules: [{ catalogItemId: 'fastener.screw.drywall-1_25in', pattern: 'perSqFt', value: 1.4 }],
  } as FasteningSpec,
};

/**
 * Vertical wood siding, hung with the boards running up the wall. `bob` board and board: wide boards with a gap, and narrow boards over
 * the gaps, so each overlaps its neighbours; `lap` shiplap, each board's rabbet under the edge of the next; `tg` tongue and groove or a
 * grooved panel, flush with a thin joint line. Sizes in mm.
 */
interface VerticalSiding {
  readonly kind: 'bob' | 'lap' | 'tg';
  /** One board's cover along the wall (the under-board plus its gap for board and board). */
  readonly pitch: number;
  /** How thick the whole layer is. */
  readonly th: number;
}
/** What a wall covering looks like: how thick, and the panel size (mm) when it goes up in panels and not a roll. */
function finishLook(id: string): { th: number; panel?: [number, number] } {
  if (/acoustic|panel/.test(id))
    return { th: /2in|50/.test(id) ? 50.8 : 25.4, panel: [609.6, 1219.2] };
  if (/carpet/.test(id)) return { th: 12 };
  if (/cork|felt|fabric/.test(id)) return { th: 8 };
  return { th: 1.5 };
}

function verticalSiding(id: string): VerticalSiding | null {
  if (/board-on-board/.test(id)) return { kind: 'bob', pitch: 203.2, th: 38.1 };
  if (/vertical-shiplap/.test(id)) return { kind: 'lap', pitch: 184.15, th: 19.05 };
  if (/vertical-t1-11/.test(id)) return { kind: 'tg', pitch: 203.2, th: 15 };
  if (/vertical-tg/.test(id)) return { kind: 'tg', pitch: 139.7, th: 19.05 };
  return null;
}

/**
 * The fasteners for a sheet of this thickness: 8d nails reach through ordinary sheathing, but panels with foam on them (ZIP R-sheathing,
 * foam board) need screws long enough to go through the foam and still bite the framing by 1-1/4 in.
 */
function fastenersFor(kind: string, thickness: number): FasteningSpec {
  const base = sheetFasteners[kind]!;
  if (kind !== 'sheathing' || thickness <= 20) return base;
  const id = thickness <= 40 ? 'fastener.screw.sheathing-3in' : 'fastener.screw.sheathing-4in';
  return { rules: [{ catalogItemId: id, pattern: 'perSqFt', value: 2.2 }] } as FasteningSpec;
}

/**
 * Role keys (ADR-0004): `plates/bottom/<i>`, `plates/top/<n>/<i>`, `studs/field/<n>` (or `e<n>` counted from the end), `studs/end/<start|end>`,
 * `studs/corner/<start|end>/<k>`, `blocking/ladder/<start|end>/<k>`, `studs/tee/<n>/<k>`, `opening:<id>/king/<l|r>`,
 * `opening:<id>/jack/<l|r>`, `opening:<id>/header/<k>`, `opening:<id>/sill`, `opening:<id>/cripple/<top|bottom>/<n>`,
 * `layer:<i>/sheet/<row>/<col>[.<k>]`, `layer:<i>/area` (coverage). The grid number n is the stud's distance from the wall's start over the spacing.
 */
function buildWall(p: WallParams, ctx: GenContext): GenResult {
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
  // (the other wall's thickness: a wall does not get shorter when its own studs get deeper)
  const meetDepth = (e: z.infer<typeof End>): number => {
    const other = e.meets ? ctx.peers?.[e.meets] : undefined;
    const stud = (other?.params as { studItem?: string } | undefined)?.studItem;
    return stud ? profileSize(item(stud))[0] : depth;
  };
  const dStart = meetDepth(p.ends.start);
  const dEnd = meetDepth(p.ends.end);
  const startX =
    p.ends.start.kind === 'through' ? -dStart / 2 : p.ends.start.kind === 'butt' ? dStart / 2 : 0;
  const endX =
    p.ends.end.kind === 'through' ? L + dEnd / 2 : p.ends.end.kind === 'butt' ? L - dEnd / 2 : L;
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
    /** Jack (trimmer) studs at each end: wider headers need more under them. */
    jacks: number;
    /** From the rough opening's edge to the outside of the king stud. */
    ext: number;
  }
  const opens: Open[] = [];
  for (const h of ctx.hosted) {
    if (h.type !== 'opening') continue;
    const r = OpeningParams.safeParse(h.params);
    if (!r.success) continue;
    const o = r.data;
    const xl = o.offset - o.roughWidth / 2;
    const xr = o.offset + o.roughWidth / 2;
    const jacks = jackCount(o.roughWidth);
    const ext = (jacks + 1) * STUD_T;
    if (xl - ext < startX - 1 || xr + ext > endX + 1)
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
      jacks,
      ext,
      bottom: base + o.sillHeight,
      top: base + o.sillHeight + o.roughHeight,
    });
  }
  opens.sort((a, b) => a.xl - b.xl);
  for (let i = 1; i < opens.length; i++)
    if (opens[i]!.xl - opens[i]!.ext < opens[i - 1]!.xr + opens[i - 1]!.ext)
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
  /** What sheets are fastened to: studs (x, and how high they stand) and, below, the plates, headers and sills across them. */
  const framingUp: Array<{ at: number; from: number; to: number }> = [];
  const framingAcross: Array<{ at: number; from: number; to: number }> = [];
  const stud = (roleKey: string, x: number, from: number, to: number): void => {
    if (to - from < 20) return;
    studXs.push(x);
    framingUp.push({ at: x, from, to });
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
  const headerItem = (o: Open) => item(headerItemFor(o.p));
  for (const o of opens) {
    const key = `opening:${o.id}`;
    const kingX = [o.xl - o.ext + half, o.xr + o.ext - half];
    (['l', 'r'] as const).forEach((side, i) => {
      const dir = i === 0 ? -1 : 1;
      const edge = i === 0 ? o.xl : o.xr;
      stud(`${key}/king/${side}`, claim(kingX[i]!), zPlateTop, zTopBottom);
      // the trimmers stand on the plate (or the floor, for a door) and carry the header; the first is against the opening
      for (let j = 0; j < o.jacks; j++)
        stud(
          `${key}/jack/${side}${j ? `/${j}` : ''}`,
          claim(edge + dir * (half + j * STUD_T)),
          o.p.kind !== 'window' ? base : zPlateTop,
          o.top,
        );
    });
    const [hw] = profileSize(headerItem(o));
    const span = o.xr - o.xl + 2 * o.jacks * STUD_T;
    // in a wall deeper than the plies, a two-ply header sits against the two faces with a spacer of sheathing between, so the header is as thick as the studs
    const gap = depth - o.p.header.plies * STUD_T;
    const spaced = o.p.header.plies === 2 && gap >= 12;
    if (spaced && !massing) {
      // the spacer is cut from sheathing in pieces no longer than the sheet is wide
      const x0 = o.xl - o.jacks * STUD_T;
      const x1 = o.xr + o.jacks * STUD_T;
      const pieces = Math.max(1, Math.ceil((x1 - x0) / 1200));
      for (let n = 0; n < pieces; n++) {
        const a = x0 + ((x1 - x0) * n) / pieces;
        const b = x0 + ((x1 - x0) * (n + 1)) / pieces;
        parts.push({
          roleKey: n === 0 ? `${key}/header/spacer` : `${key}/header/spacer/${n}`,
          catalogItemId: 'sheet.osb.1_2',
          transform: { position: { x: 0, y: 0, z: 0 }, rotation: STAND_UP },
          dims: {
            kind: 'sheet',
            outline: {
              outer: [
                { x: a, y: o.top },
                { x: b, y: o.top },
                { x: b, y: o.top + hw },
                { x: a, y: o.top + hw },
              ],
            },
            thicknessOverride: gap,
          } as PartDims,
          layer: 'framing',
        });
      }
    }
    for (let k = 0; k < o.p.header.plies; k++) {
      const y = spaced
        ? (k === 0 ? -1 : 1) * (depth / 2 - STUD_T / 2)
        : (k - (o.p.header.plies - 1) / 2) * STUD_T;
      parts.push({
        roleKey: `${key}/header/${k}`,
        catalogItemId: headerItemFor(o.p),
        transform: placeLinear(
          { x: o.xl - o.jacks * STUD_T, y, z: o.top + hw / 2 },
          { x: o.xr + o.jacks * STUD_T, y, z: o.top + hw / 2 },
          { roll: Math.PI / 2 },
        ).transform,
        dims: { kind: 'linear', length: span },
        layer: 'framing',
      });
    }
    if (o.p.kind === 'window')
      // a doubled sill: a second flat 2x under the first, the cripples stand under both
      [0, 1].forEach((n) =>
        parts.push({
          roleKey: n === 0 ? `${key}/sill` : `${key}/sill/1`,
          catalogItemId: p.studItem,
          transform: placeLinear(
            { x: o.xl, y: 0, z: o.bottom - half - n * STUD_T },
            { x: o.xr, y: 0, z: o.bottom - half - n * STUD_T },
          ).transform,
          dims: { kind: 'linear', length: o.xr - o.xl },
          layer: 'framing',
        }),
      );
  }

  // field studs on the grid, left out where something else stands
  const fromEnd = p.layoutFrom === 'end';
  const stepsMax = Math.ceil(L / p.spacing) + 1;
  const inOpening = (x: number): Open | undefined =>
    opens.find((o) => x > o.xl - o.ext - half && x < o.xr + o.ext + half);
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
        stud(`opening:${o.id}/cripple/bottom/${label}`, x, zPlateTop, o.bottom - 2 * STUD_T);
    }
  }

  // ── plates ──
  const bottomItem = p.plates.bottomItem ?? p.studItem;
  const supports = [...studXs].sort((a, b) => a - b);
  const doors = opens.filter((o) => o.p.kind !== 'window');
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

  // what the sheets are fastened to across the wall: the plates, the headers and the sills
  for (const [a, b] of bottomRuns) framingAcross.push({ at: base + half, from: a, to: b });
  for (let n = 0; n < topN; n++)
    framingAcross.push({ at: zTopBottom + half + n * STUD_T, from: startX, to: endX });
  for (const o of opens) {
    const [hw] = profileSize(headerItem(o));
    framingAcross.push({
      at: o.top + hw / 2,
      from: o.xl - o.jacks * STUD_T,
      to: o.xr + o.jacks * STUD_T,
    });
    if (o.p.kind === 'window')
      for (const n of [0, 1])
        framingAcross.push({ at: o.bottom - half - n * STUD_T, from: o.xl, to: o.xr });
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
  // insulation also stops at the headers and sills: they fill the space across the top (and bottom) of an opening
  const solid = opens.flatMap((o) => {
    const [hw] = profileSize(headerItem(o));
    const box = (x0: number, z0: number, x1: number, z1: number): Polygon => ({
      outer: [
        { x: x0, y: z0 },
        { x: x1, y: z0 },
        { x: x1, y: z1 },
        { x: x0, y: z1 },
      ],
    });
    return [
      box(o.xl - o.jacks * STUD_T, o.top, o.xr + o.jacks * STUD_T, o.top + hw),
      ...(o.p.kind === 'window' ? [box(o.xl, o.bottom - 2 * STUD_T, o.xr, o.bottom)] : []),
    ];
  });
  const cutBatts = solid.length ? difference(cut, solid) : cut;
  // electrical boxes hosted on this wall: the sheets on their side are cut for them (a little clear all round)
  const boxCuts = ctx.hosted.flatMap((h) => {
    if (h.type !== 'wallBox') return [];
    const r = WallBoxParams.safeParse(h.params);
    const size = r.success ? item(r.data.item)?.unit?.size : undefined;
    if (!r.success || !size) return [];
    const b = r.data;
    const pad = 1.5;
    return [
      {
        side: b.side,
        poly: {
          outer: [
            { x: b.offset - size.x / 2 - pad, y: base + b.height - size.z / 2 - pad },
            { x: b.offset + size.x / 2 + pad, y: base + b.height - size.z / 2 - pad },
            { x: b.offset + size.x / 2 + pad, y: base + b.height + size.z / 2 + pad },
            { x: b.offset - size.x / 2 - pad, y: base + b.height + size.z / 2 + pad },
          ],
        },
      },
    ];
  });
  // two boxes on one face cannot share the same hole in the sheets
  for (let i = 0; i < boxCuts.length; i++)
    for (let j = i + 1; j < boxCuts.length; j++) {
      const a = boxCuts[i]!;
      const b = boxCuts[j]!;
      if (a.side !== b.side) continue;
      const ax = a.poly.outer.map((q) => q.x);
      const ay = a.poly.outer.map((q) => q.y);
      const bx = b.poly.outer.map((q) => q.x);
      const by = b.poly.outer.map((q) => q.y);
      if (
        Math.min(...ax) < Math.max(...bx) - 3 &&
        Math.min(...bx) < Math.max(...ax) - 3 &&
        Math.min(...ay) < Math.max(...by) - 3 &&
        Math.min(...by) < Math.max(...ay) - 3
      )
        diagnostics.push({
          severity: 'error',
          code: 'BOX_OVERLAP',
          message: 'Two electrical boxes are on top of each other: move one',
        });
    }
  const cutFor = (side: string): Polygon[] => {
    const holes = boxCuts.filter((c) => c.side === side).map((c) => c.poly);
    return holes.length > 0 ? difference(cut, holes) : cut;
  };
  const netArea = cut.reduce((s, q) => s + polygonArea(q), 0);
  /** How far a layer stands off the framing: sheets by their thickness, house wrap and siding by what they are; batts sit between the studs and add nothing. */
  const isFoamBoard = (l: z.infer<typeof Layer>): boolean =>
    l.kind === 'insulation' && Boolean(item(l.item)?.sheet) && /foam-board/.test(l.item);
  const thicknessOf = (l: z.infer<typeof Layer>): number => {
    const sheet = item(l.item)?.sheet?.thickness;
    // cut-to-fit batts and boards sit between the studs; rigid foam board is a continuous layer over the framing
    if (l.kind === 'insulation') return isFoamBoard(l) ? (sheet ?? 0) : 0;
    if (sheet !== undefined) return sheet;
    if (l.kind === 'wrb') return 1;
    if (l.kind === 'finish') return finishLook(l.item).th;
    if (l.kind === 'siding' && verticalSiding(l.item)) return verticalSiding(l.item)!.th;
    if (l.kind === 'siding')
      return /vinyl/.test(l.item) ? 1.6 : /board-batten/.test(l.item) ? 12 : 11;
    return 0;
  };
  const exterior = p.layers.map((l, i) => ({ l, i })).filter((x) => x.l.side === 'exterior');
  const interior = p.layers.map((l, i) => ({ l, i })).filter((x) => x.l.side === 'interior');
  // exterior layers build outward from the framing (the last in the list is next to it); sheets extrude toward -y from where they are put
  const place: Array<{ l: z.infer<typeof Layer>; i: number; y: number }> = [];
  let ye = depth / 2;
  for (const { l, i } of [...exterior].reverse()) {
    place.push({ l, i, y: -ye });
    ye += thicknessOf(l);
  }
  let yi = depth / 2;
  for (const { l, i } of interior) {
    yi += thicknessOf(l);
    place.push({ l, i, y: yi });
  }
  /** What a layer that is bought by the area looks like: batts in the stud bays, a skin of wrap, courses of siding. */
  const drawLayer = (l: z.infer<typeof Layer>, i: number, y: number): GeneratedPart[] => {
    const out: GeneratedPart[] = [];
    const owner = item(l.item);
    const colour = l.color ?? owner?.appearance?.color;
    const strip = (
      key: string,
      region: Polygon,
      at: number,
      th: number,
      cls: 'fabric' | 'matte',
      paint?: string,
    ): void => {
      const outline: PartDims = {
        kind: 'sheet',
        outline: {
          outer: region.outer.map((q) => ({ x: q.x, y: q.y })),
          ...(region.holes
            ? { holes: region.holes.map((h) => h.map((q) => ({ x: q.x, y: q.y }))) }
            : {}),
        },
        thicknessOverride: Math.max(0.5, th),
      } as PartDims;
      out.push({
        roleKey: key,
        catalogItemId: `display.mat.${cls}`,
        transform: { position: { x: 0, y: at, z: 0 }, rotation: STAND_UP },
        dims: outline,
        layer: 'finish',
        ...((paint ?? colour)
          ? { finish: [{ catalogItemId: `display.mat.${cls}`, color: (paint ?? colour)! }] }
          : {}),
      });
    };
    const rect = (x0: number, z0: number, x1: number, z1: number): Polygon => ({
      outer: [
        { x: x0, y: z0 },
        { x: x1, y: z0 },
        { x: x1, y: z1 },
        { x: x0, y: z1 },
      ],
    });
    const clip = (r: Polygon): Polygon[] => intersect([r], cut);
    if (l.kind === 'insulation') {
      // a batt fills each bay between two studs, as thick as its R-value makes it (never thicker than the wall is deep)
      const r = /r(\d+)/.exec(l.item)?.[1];
      const rv = r ? Number(r) : 13;
      // an item that names its thickness (`-3_5in-`) is that thick; otherwise it follows the R-value
      const inch = /-(\d+)(?:_(\d+))?in-/.exec(l.item);
      const named = inch ? Number(`${inch[1]}.${inch[2] ?? 0}`) * 25.4 : null;
      const want = named ?? (rv <= 15 ? 88.9 : rv <= 19 ? 158.75 : rv <= 23 ? 139.7 : 241.3);
      const th = Math.min(want, depth - 2);
      // fiberglass batts come faced with kraft paper (or foil) on the room side, the R-value printed on it; rock wool comes bare
      // closed-cell spray foam is a skin sprayed on the sheathing, not a fill of the whole bay
      const closedCell = /closed-cell/.test(l.item);
      const facing = l.facing ?? (/^insulation\.batt\./.test(l.item) ? 'kraft' : 'none');
      const xs = [...new Set(studXs.map((x) => Math.round(x * 100) / 100))].sort((a, b) => a - b);
      let n = 0;
      for (let k = 0; k + 1 < xs.length; k++) {
        const x0 = xs[k]! + half;
        const x1 = xs[k + 1]! - half;
        if (x1 - x0 < 25) continue;
        intersect([rect(x0, zPlateTop, x1, zTopBottom)], cutBatts).forEach((piece, j) => {
          const key = `layer:${i}/batt/${n}${j > 0 ? `.${j}` : ''}`;
          strip(key, piece, closedCell ? th - depth / 2 : th / 2, th, 'fabric');
          if (facing === 'none') return;
          // the facing on the room side, a little wider than the bay (its flanges are stapled to the studs), with the R-value printed on it
          const bb = bounds(piece.outer);
          const paper = rect(Math.max(x0 - 19, bb.x0 - 19), bb.y0, bb.x1 + 19, bb.y1);
          strip(
            `${key}/facing`,
            paper,
            th / 2 + 0.8,
            0.8,
            'matte',
            facing === 'foil' ? '#c9ced4' : '#b78a5c',
          );
          const text = `R-${rv}`;
          const width = glyphsWidth(text);
          const cx = (bb.x0 + bb.x1) / 2 - width / 2;
          // printed near the middle of the bay, and again each 4 ft up for a tall one
          for (let z = Math.max(bb.y0 + 200, bb.y0); z < bb.y1 - 80; z += 1219.2) {
            if (bb.x1 - bb.x0 < width + 10) break;
            glyphStrokes(text, cx, z).forEach((r, g) =>
              strip(`${key}/print/${z.toFixed(0)}.${g}`, r, th / 2 + 1.1, 0.3, 'matte', '#8c2a2a'),
            );
          }
        });
        n++;
      }
    } else if (l.kind === 'finish') {
      const f = finishLook(l.item);
      if (f.panel) {
        // acoustic panels: 2 ft x 4 ft with a seam between them
        const [pw, ph] = f.panel;
        let c = 0;
        for (let x = startX; x < endX - 1; x += pw)
          for (let z = base; z < base + p.height - 1; z += ph, c++)
            clip(
              rect(
                x + 3,
                z + 3,
                Math.min(endX, x + pw) - 3,
                Math.min(base + p.height - 1, z + ph) - 3,
              ),
            ).forEach((piece, j) =>
              strip(`layer:${i}/panel/${c}${j > 0 ? `.${j}` : ''}`, piece, y, f.th, 'fabric'),
            );
      } else
        cut.forEach((region, j) =>
          strip(`layer:${i}/cover${j > 0 ? `.${j}` : ''}`, region, y, f.th, 'fabric'),
        );
    } else if (l.kind === 'wrb') {
      cut.forEach((region, j) =>
        strip(`layer:${i}/wrap${j > 0 ? `.${j}` : ''}`, region, y, 1, 'matte'),
      );
    } else if (l.kind === 'siding' && verticalSiding(l.item)) {
      const v = verticalSiding(l.item)!;
      const top = base + p.height - 1;
      let c = 0;
      const board = (key: string, x0: number, x1: number, at: number, th: number): void => {
        clip(rect(Math.max(x0, startX), base, Math.min(x1, endX), top)).forEach((piece, j) =>
          strip(`${key}${j > 0 ? `.${j}` : ''}`, piece, at, th, 'matte'),
        );
      };
      for (let x = startX; x < endX - 1; x += v.pitch, c++) {
        const x1 = Math.min(endX, x + v.pitch);
        if (v.kind === 'bob') {
          // an under-board with a gap, and an over-board centred on the next gap, standing proud of it
          const half = v.th / 2;
          board(`layer:${i}/under/${c}`, x, x1 - 25.4, y, half);
          board(`layer:${i}/over/${c}`, x1 - 25.4 - 25.4, x1 + 50.8 - 25.4, y - half, half);
        } else if (v.kind === 'lap') {
          // the board's rabbeted edge is half thick; the edge of the board before it lies over that
          const lapW = 12.7;
          board(`layer:${i}/board/${c}`, x + lapW, x1, y, v.th);
          board(`layer:${i}/rabbet/${c}`, x, x + lapW, y, v.th / 2);
          if (c > 0) board(`layer:${i}/tab/${c}`, x, x + lapW, y - v.th / 2, v.th / 2);
        } else board(`layer:${i}/board/${c}`, x, x1 - 1.5, y, v.th);
      }
    } else if (l.kind === 'siding') {
      const exposure =
        l.exposure ??
        (/board-batten/.test(l.item)
          ? 304.8
          : /d4|vinyl/.test(l.item)
            ? 108
            : /lap/.test(l.item)
              ? 177.8
              : 200);
      const th = thicknessOf(l);
      const gap = Math.min(3, exposure * 0.04);
      let c = 0;
      for (let z = base; z < base + p.height - 1; z += exposure, c++) {
        const top = Math.min(base + p.height, z + exposure);
        clip(rect(startX, z, endX, top - gap)).forEach((piece, j) =>
          strip(`layer:${i}/course/${c}${j > 0 ? `.${j}` : ''}`, piece, y, th, 'matte'),
        );
      }
    }
    return out;
  };
  for (const { l, i, y } of place) {
    const sheet = item(l.item)?.sheet;
    if ((l.kind === 'sheathing' || l.kind === 'drywall' || isFoamBoard(l)) && sheet) {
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
      // a sheet that an opening cuts into pieces gives several pieces for one grid cell: the first keeps the plain key
      const seen = new Map<string, number>();
      const layerCells: Array<{ rect: Rect; outline: Polygon }> = [];
      for (const region of cutFor(l.side))
        for (const c of fillSheets(
          region,
          { width: w, length: h },
          {
            stagger: l.stagger ?? l.orientation === 'horizontal',
            origin: { x: startX, y: base },
          },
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
          const cell = `layer:${i}/sheet/${c.row}/${c.col}`;
          if (c.full || c.outline.outer.length > 0) {
            const xs = c.outline.outer.map((q) => q.x);
            const ys = c.outline.outer.map((q) => q.y);
            layerCells.push({
              rect: {
                x0: Math.min(...xs),
                y0: Math.min(...ys),
                x1: Math.max(...xs),
                y1: Math.max(...ys),
              },
              outline: c.outline,
            });
          }
          const k = seen.get(cell) ?? 0;
          seen.set(cell, k + 1);
          parts.push({
            roleKey: k === 0 ? cell : `${cell}.${k}`,
            catalogItemId: l.item,
            transform: { position: { x: 0, y, z: 0 }, rotation: STAND_UP },
            dims: outline,
            ...(sheetFasteners[l.kind]
              ? {
                  fastening: {
                    ...fastenersFor(l.kind, sheet.thickness),
                    supports: { x: framingUp, y: framingAcross },
                  } as FasteningSpec,
                }
              : {}),
            layer: l.kind === 'drywall' ? 'finish' : 'sheathing',
          });
        }
      // the seams between the sheets, and for drywall being finished the tape, joint compound and the dimples over the screws
      const isDrywall = l.kind === 'drywall';
      parts.push(
        ...sheetDetailParts({
          roleBase: `layer:${i}`,
          y,
          thickness: thicknessOf(l),
          side: l.side,
          look: isDrywall
            ? { seamWidth: 1.5, seamColor: '#a8a496' }
            : { seamWidth: 3, seamColor: '#4a4234' },
          ...(isDrywall && p.drywallFinish
            ? {
                finish: {
                  tape: Boolean(p.drywallFinish.tape),
                  compound: Boolean(p.drywallFinish.compound),
                },
              }
            : {}),
          cells: layerCells,
          region: cutFor(l.side),
          supports: { x: framingUp, y: framingAcross },
          ...(l.kind === 'sheathing' && p.sheathingTape
            ? { seamTape: { width: ZIP_TAPE_WIDTH, color: '#b3322a' } }
            : {}),
        }),
      );
    } else {
      // bought by the area (batts, house wrap, siding): counted from the face's area, and drawn so it can be seen
      parts.push({
        roleKey: `layer:${i}/area`,
        catalogItemId: l.item,
        transform: { position: { x: 0, y, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
        dims: { kind: 'coverage', area: netArea },
        layer: 'finish',
      });
      if (!massing) parts.push(...drawLayer(l, i, y));
    }
  }
  // ── ZIP tape: over every seam of the outside sheathing, counted by the seam length and the tape's width
  if (p.sheathingTape && !massing) {
    const sheathed = new Set(p.layers.flatMap((l, i) => (l.kind === 'sheathing' ? [i] : [])));
    const seamLength = parts
      .filter((x) => {
        const m = /^layer:(\d+)\/tape\//.exec(x.roleKey);
        return m !== null && sheathed.has(Number(m[1])) && x.dims.kind === 'sheet';
      })
      .reduce((n, x) => {
        const o = (x.dims as { outline: { outer: Array<{ x: number; y: number }> } }).outline.outer;
        const xs = o.map((q) => q.x);
        const ys = o.map((q) => q.y);
        return n + Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      }, 0);
    if (seamLength > 0)
      parts.push({
        roleKey: 'sheathing/tape',
        catalogItemId: p.sheathingTape,
        transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
        dims: { kind: 'coverage', area: seamLength * ZIP_TAPE_WIDTH },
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
  peers: (a) => {
    const ends = (a.params as { ends?: { start?: { meets?: string }; end?: { meets?: string } } })
      .ends;
    return [ends?.start?.meets, ends?.end?.meets].filter((x): x is string => Boolean(x));
  },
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

const IN_MM = 25.4;
/** How far past a new opening the drywall patch reaches. */
const PATCH_MARGIN = 12 * IN_MM;

const sameShape = (a: GeneratedPart, b: GeneratedPart): boolean =>
  a.catalogItemId === b.catalogItemId &&
  JSON.stringify(a.dims) === JSON.stringify(b.dims) &&
  JSON.stringify(a.transform) === JSON.stringify(b.transform);

/**
 * A wall, and in a remodel the wall as it was plus what a new opening does to it (remodel-phasing-and-options.md §1). When an
 * opening was made in a later phase than its wall, the framing is generated twice, without that opening and with it, and compared:
 * what only the old framing has is demolished by the opening's phase, what only the new has is built in it, and what is the same
 * stays existing. The finish layers stay as they were, with a patch (a coverage line) round each new opening.
 */
export function generateWall(p: WallParams, ctx: GenContext): GenResult {
  const wallPhase = ctx.phaseOf(ctx.assemblyId);
  const later = ctx.hosted.filter((h) => {
    if (h.type !== 'opening') return false;
    const ph = ctx.phaseOf(h.assemblyId);
    return ph !== undefined && ph !== wallPhase;
  });
  if (later.length === 0) return buildWall(p, ctx);

  const laterIds = new Set(later.map((h) => h.assemblyId));
  const now = buildWall(p, ctx);
  const was = buildWall(p, {
    ...ctx,
    hosted: ctx.hosted.filter((h) => !laterIds.has(h.assemblyId)),
  });

  // which new opening a part belongs to: the nearest along the wall
  const offsetOf = (h: (typeof later)[number]): number =>
    Number((h.params as { offset?: number }).offset ?? 0);
  const phaseNear = (x: number): string => {
    let best = later[0]!;
    for (const h of later) if (Math.abs(offsetOf(h) - x) < Math.abs(offsetOf(best) - x)) best = h;
    return ctx.phaseOf(best.assemblyId)!;
  };

  const parts: GeneratedPart[] = [];
  const nowByKey = new Map(now.parts.map((q) => [q.roleKey, q]));
  const wasByKey = new Map(was.parts.map((q) => [q.roleKey, q]));
  for (const q of was.parts) {
    if (q.layer !== 'framing') {
      parts.push(q); // the existing finish layers, as they were
      continue;
    }
    const n = nowByKey.get(q.roleKey);
    if (n && sameShape(q, n)) parts.push(q);
    else parts.push({ ...q, phaseDemolishedId: phaseNear(q.transform.position.x) });
  }
  for (const q of now.parts) {
    if (q.layer !== 'framing') continue;
    const w = wasByKey.get(q.roleKey);
    if (w && sameShape(w, q)) continue;
    const key = w ? `${q.roleKey}~new` : q.roleKey; // a member that is cut or moved keeps its old self as the demolished one
    parts.push({ ...q, roleKey: key, phaseCreatedId: phaseNear(q.transform.position.x) });
  }

  // the patch: finish added back round each new opening, cut from sheets in the opening's phase
  const sheetLayers = p.layers
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => l.kind === 'drywall' || l.kind === 'sheathing');
  for (const h of later) {
    const o = OpeningParams.safeParse(h.params);
    if (!o.success) continue;
    const w = o.data.roughWidth;
    const ht = o.data.roughHeight;
    const x0 = o.data.offset - w / 2;
    const z0 = (p.baseOffset ?? 0) + o.data.sillHeight;
    const wallTop = (p.baseOffset ?? 0) + p.height;
    const box = (a: number, b: number, c: number, d: number): Polygon => ({
      outer: [
        { x: a, y: b },
        { x: c, y: b },
        { x: c, y: d },
        { x: a, y: d },
      ],
    });
    // the ring round the opening, as four strips so each fits on a sheet
    const ax0 = Math.max(0, x0 - PATCH_MARGIN);
    const ax1 = Math.min(p.length, x0 + w + PATCH_MARGIN);
    const ay0 = Math.max(p.baseOffset ?? 0, z0 - PATCH_MARGIN);
    const ay1 = Math.min(wallTop, z0 + ht + PATCH_MARGIN);
    const regions = [
      box(ax0, ay0, ax1, z0), // below
      box(ax0, z0 + ht, ax1, ay1), // above
      box(ax0, z0, x0, z0 + ht), // left
      box(x0 + w, z0, ax1, z0 + ht), // right
    ].filter((r) => (r.outer[1]!.x - r.outer[0]!.x) * (r.outer[2]!.y - r.outer[0]!.y) > 100);
    for (const { l, i } of sheetLayers) {
      // the patch is a sheet cut to the ring, hung where that layer's sheets hang
      const sample = was.parts.find((q) => q.roleKey.startsWith(`layer:${i}/sheet/`));
      regions.forEach((region, k) =>
        parts.push({
          roleKey: `patch/${h.assemblyId}/${i}.${k}`,
          catalogItemId: l.item,
          transform: sample?.transform ?? { position: { x: 0, y: 0, z: 0 }, rotation: STAND_UP },
          dims: {
            kind: 'sheet',
            outline: {
              outer: region.outer.map((q) => ({ x: q.x, y: q.y })),
              ...(region.holes
                ? { holes: region.holes.map((hole) => hole.map((q) => ({ x: q.x, y: q.y }))) }
                : {}),
            },
          },
          ...(sample?.fastening ? { fastening: sample.fastening } : {}),
          layer: l.kind === 'drywall' ? 'finish' : 'sheathing',
          phaseCreatedId: ctx.phaseOf(h.assemblyId)!,
        }),
      );
    }
  }
  return {
    parts,
    diagnostics: now.diagnostics,
    ...(now.surfaces ? { surfaces: now.surfaces } : {}),
  };
}
