import {
  composeTransforms,
  TRANSFORM_IDENTITY,
  type Diagnostic,
  type PartDims,
} from '@homecad/core';
import { bandAroundPath, difference } from '@homecad/geometry';
import { z } from 'zod';
import { displayLayer, stripOutline } from '../lib/display';
import { placeLinear } from '../lib/layout';
import {
  courseCount,
  coursePieces,
  cutGap,
  isDoubleWythe,
  wallThickness,
  type Piece,
} from '../lib/masonry';
import { longestStock, profileSize, splitRun } from '../lib/stock';
import type {
  AssemblyDefinition,
  GeneratedPart,
  GeneratedSurface,
  GenContext,
  GenResult,
} from '../types';

const IN = 25.4;
const Pt = z.object({ x: z.number(), y: z.number() });

/**
 * A wall of masonry units laid in courses along a centre line: brick, concrete block, or anything in the catalog sold by the
 * unit. Frame: the path is in the assembly's own plan; z = 0 is the bottom of the first course (`startCourseElevation` lifts it).
 */
export const MasonryWallParams = z.object({
  /** Corner points of the centre line, in order. Two points make a straight wall. */
  path: z.array(Pt).min(2),
  /** Close the path back to its first point. */
  closed: z.boolean().default(false),
  /** Height to build to; whole courses only, so the wall comes out at or just under this. */
  height: z
    .number()
    .positive()
    .default(36 * IN),
  unitItem: z.string().default('masonry.brick.modular'),
  /** Used for the pieces that are exactly half a unit, when the catalog has one (CMU). Other cut pieces are cut from whole units. */
  halfItem: z.string().optional(),
  bond: z.enum(['running', 'stack', 'flemish', 'english']).default('running'),
  mortarJoint: z
    .number()
    .positive()
    .default(0.375 * IN),
  mortarItem: z.string().default('masonry.mortar.type-s'),
  startCourseElevation: z.number().default(0),
  /** At corners the courses either lock together (each wall runs through on alternate courses) or one always butts the other. */
  corners: z.enum(['interlock', 'butt']).default('interlock'),
  /** Hollow units (concrete block): mortar goes on the face shells only, and the cores can be grouted. */
  hollow: z.boolean().default(false),
  /** The share of a hollow unit's plan area that is open core. */
  coreFraction: z.number().min(0).max(0.9).default(0.55),
  reinforcement: z
    .object({
      verticalItem: z.string().default('concrete.rebar.4'),
      verticalSpacing: z
        .number()
        .positive()
        .default(32 * IN),
      /** How far a bar goes down into the footing. */
      embed: z
        .number()
        .min(0)
        .default(24 * IN),
      groutItem: z.string().default('masonry.grout.coarse'),
      groutFill: z.enum(['none', 'reinforcedCells', 'all']).default('reinforcedCells'),
    })
    .nullable()
    .default(null),
  /**
   * A strip footing under the wall, centred on it, with continuous bars. The wall's vertical bars then start inside the footing (and
   * rise into the cores, which are grouted), so the footing and the wall are tied together. `null`: the wall stands on something else.
   */
  footing: z
    .object({
      width: z
        .number()
        .positive()
        .default(16 * IN),
      depth: z
        .number()
        .positive()
        .default(8 * IN),
      item: z.string().default('concrete.mix.general'),
      barItem: z.string().default('concrete.rebar.4'),
      /** Continuous bars along the footing (spread across its width). */
      bars: z.number().int().min(0).default(2),
      /** Concrete over the bars, down to the bottom of the footing. */
      cover: z
        .number()
        .min(0)
        .default(3 * IN),
    })
    .nullable()
    .default(null),
  /** A course of bond-beam units with a continuous bar in it, every so many courses (0 for none). */
  bondBeam: z
    .object({
      item: z.string().default('masonry.cmu.8x8x16-bond-beam'),
      every: z.number().int().min(0).default(0),
      barItem: z.string().default('concrete.rebar.4'),
    })
    .nullable()
    .default(null),
  /** Units laid flat on top of the last course. */
  cap: z.object({ item: z.string() }).nullable().default(null),
  /** The unit that spans an opening, in the course above it (a lintel block). Without one an opening gets a warning. */
  lintelItem: z.string().optional(),
});
export type MasonryWallParams = z.infer<typeof MasonryWallParams>;

/** The open share of a hollow block's plan from its real core size, or `undefined` for a block that is not modelled. */
function coreFractionOf(
  h: { faceShell: number; endShell: number; web: number; cores: 1 | 2 } | undefined,
  L: number,
  t: number,
): number | undefined {
  if (!h) return undefined;
  const coreLen = h.cores === 2 ? (L - 2 * h.endShell - h.web) / 2 : L - 2 * h.endShell;
  return coreLen > 0 ? (h.cores * coreLen * (t - 2 * h.faceShell)) / (L * t) : undefined;
}
const polygonAreaOf = (pts: ReadonlyArray<{ x: number; y: number }>): number => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const q = pts[i]!;
    const r = pts[(i + 1) % pts.length]!;
    a += q.x * r.y - r.x * q.y;
  }
  return Math.abs(a / 2);
};
const bulk = (mm3: number): PartDims => ({ kind: 'bulk', volume: { mode: 'explicit', mm3 } });
const rotZ = (a: number) => ({ x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) });

interface Run {
  readonly a: { x: number; y: number };
  readonly dir: { x: number; y: number };
  readonly len: number;
}

function runsOf(p: MasonryWallParams): Run[] {
  const pts = p.closed ? [...p.path, p.path[0]!] : p.path;
  const out: Run[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1) continue;
    out.push({ a, dir: { x: (b.x - a.x) / len, y: (b.y - a.y) / len }, len });
  }
  return out;
}

/**
 * Role keys: `course/<n>/unit/<run>.<i>` (whole units), `course/<n>/half/<run>.<i>` (half units, from `halfItem`),
 * `course/<n>/cut/<run>.<i>` (units cut to fit), `course/<n>/lintel/<run>.<i>`, `course/<n>/bondBeam/<run>.<i>`, `cap/<run>.<i>`,
 * `rebar/vertical/<run>.<k>`, `rebar/beam/<n>/<run>.<i>`, `mortar`, `grout`. A bond with headers has the unit's own length for a
 * thickness, so its stretchers sit in two rows (`.<row>` is added to the unit index).
 */
export function generateMasonryWall(p: MasonryWallParams, ctx: GenContext): GenResult {
  const parts: GeneratedPart[] = [];
  const diagnostics: Diagnostic[] = [];
  const unit = ctx.catalog.get(p.unitItem)?.unit?.size;
  if (!unit) {
    diagnostics.push({
      severity: 'error',
      code: 'MASONRY_NO_UNIT',
      message: `“${p.unitItem}” is not a unit in the catalog, so there is nothing to lay`,
    });
    return { parts, diagnostics };
  }
  const hollowSpec = ctx.catalog.get(p.unitItem)?.unit?.hollow;
  const L = unit.x;
  const t = unit.y;
  const j = p.mortarJoint;
  const T = wallThickness(p.bond, L, t);
  const double = isDoubleWythe(p.bond);
  const { courses, built } = courseCount(p.height, unit.z, j);
  const courseH = unit.z + j;
  if (p.height - built > 1)
    diagnostics.push({
      severity: 'info',
      code: 'MASONRY_HEIGHT_ROUNDED',
      message: `Whole courses make a wall ${(built / IN).toFixed(2)}" high, not ${(p.height / IN).toFixed(2)}"`,
    });
  const runs = runsOf(p);
  if (runs.length === 0) return { parts, diagnostics };
  const z0 = p.startCourseElevation;
  const halfSize = p.halfItem ? ctx.catalog.get(p.halfItem)?.unit?.size : undefined;

  // corners: how far each run reaches past, or stops short of, its end points on a course
  const spanOf = (run: number, course: number): [number, number] => {
    const r = runs[run]!;
    const n = runs.length;
    const hasStart = p.closed || run > 0;
    const hasEnd = p.closed || run < n - 1;
    let from = 0;
    let to = r.len;
    if (hasStart) from = isRunThrough(run, course, false) ? -T / 2 : T / 2;
    if (hasEnd) to = isRunThrough(run, course, true) ? r.len + T / 2 : r.len - T / 2;
    return [from, to];
  };
  function isRunThrough(run: number, course: number, atEnd: boolean): boolean {
    if (p.corners === 'butt') return atEnd; // the earlier run runs through its end; the later butts at its start
    // interlock: at each corner the run that goes through swaps every course
    const corner = atEnd ? run : run - 1;
    const earlierThrough = (corner + course) % 2 === 0;
    return atEnd ? earlierThrough : !earlierThrough;
  }

  // openings hosted on a single straight wall
  const openings = ctx.hosted
    .filter((h) => h.type === 'opening')
    .map((h) => {
      const q = h.params as {
        offset?: number;
        roughWidth?: number;
        roughHeight?: number;
        sillHeight?: number;
      };
      const w = q.roughWidth ?? 965.2;
      const c = q.offset ?? 0;
      return {
        from: c - w / 2,
        to: c + w / 2,
        bottom: q.sillHeight ?? 0,
        top: (q.sillHeight ?? 0) + (q.roughHeight ?? 2082.8),
      };
    });
  if (openings.length > 0 && runs.length > 1)
    diagnostics.push({
      severity: 'warning',
      code: 'MASONRY_OPENING_BENT_WALL',
      message:
        'Openings are only cut in a masonry wall with a straight path; the wall is built without them',
    });
  const cutOpenings = runs.length === 1 ? openings : [];
  if (cutOpenings.length > 0 && !p.lintelItem)
    diagnostics.push({
      severity: 'warning',
      code: 'MASONRY_NO_LINTEL',
      message: 'There is an opening but no lintel: choose a lintel unit or steel angle for it',
    });

  const at = (run: Run, u: number, y: number) => ({
    x: run.a.x + run.dir.x * u - run.dir.y * y,
    y: run.a.y + run.dir.y * u + run.dir.x * y,
  });
  const angle = (run: Run): number => Math.atan2(run.dir.y, run.dir.x);

  const pushPiece = (
    run: Run,
    ri: number,
    course: number,
    z: number,
    piece: Piece,
    i: number,
    kind: 'unit' | 'lintel' | 'bondBeam',
    itemId: string,
    size: { x: number; y: number },
    tally: { units: number; area: number },
  ): void => {
    const len = piece.b - piece.a;
    const rowOffset =
      double && piece.orient === 'stretcher' ? (piece.row === 0 ? -1 : 1) * (T / 2 - t / 2) : 0;
    const across = piece.orient === 'header' ? L : t;
    const suffix =
      double && piece.orient === 'stretcher' ? `${ri}.${i}.${piece.row}` : `${ri}.${i}`;
    tally.area += len * across;
    const whole = piece.full && kind !== 'lintel';
    const isHalf =
      kind === 'unit' &&
      halfSize &&
      Math.abs(len - halfSize.x) < 0.6 &&
      piece.orient === 'stretcher' &&
      Math.abs(across - halfSize.y) < 0.6;
    if (whole || isHalf) {
      const id = isHalf ? p.halfItem! : itemId;
      const centre = at(run, (piece.a + piece.b) / 2, rowOffset);
      parts.push({
        roleKey: `course/${course}/${isHalf ? 'half' : kind}/${suffix}`,
        catalogItemId: id,
        transform: {
          position: { x: centre.x, y: centre.y, z },
          rotation: rotZ(angle(run) + (piece.orient === 'header' ? Math.PI / 2 : 0)),
        },
        dims: { kind: 'unit' },
        layer: 'masonry',
      });
      tally.units += 1;
      return;
    }
    const corners = [
      at(run, piece.a, rowOffset - across / 2),
      at(run, piece.b, rowOffset - across / 2),
      at(run, piece.b, rowOffset + across / 2),
      at(run, piece.a, rowOffset + across / 2),
    ];
    // a cut hollow block keeps its cores, cut off where the block is: they are laid out as in a whole block from the cut's start
    const spec = piece.orient === 'stretcher' ? ctx.catalog.get(itemId)?.unit?.hollow : undefined;
    let outline: {
      outer: Array<{ x: number; y: number }>;
      holes?: Array<Array<{ x: number; y: number }>>;
    } = {
      outer: corners,
    };
    if (spec) {
      const uLen = size.x;
      const coreLen =
        spec.cores === 2 ? (uLen - 2 * spec.endShell - spec.web) / 2 : uLen - 2 * spec.endShell;
      const y0 = rowOffset - across / 2 + spec.faceShell;
      const y1 = rowOffset + across / 2 - spec.faceShell;
      const spans: Array<[number, number]> =
        spec.cores === 2
          ? [
              [spec.endShell, spec.endShell + coreLen],
              [uLen - spec.endShell - coreLen, uLen - spec.endShell],
            ]
          : [[spec.endShell, uLen - spec.endShell]];
      if (coreLen > 0 && y1 > y0) {
        const cores = spans.map(([a0, a1]) => ({
          outer: [
            { x: piece.a + a0, y: y0 },
            { x: piece.a + a1, y: y0 },
            { x: piece.a + a1, y: y1 },
            { x: piece.a + a0, y: y1 },
          ],
        }));
        const rect = {
          outer: [
            { x: piece.a, y: rowOffset - across / 2 },
            { x: piece.b, y: rowOffset - across / 2 },
            { x: piece.b, y: rowOffset + across / 2 },
            { x: piece.a, y: rowOffset + across / 2 },
          ],
        };
        // the biggest piece left (a cut can split off a sliver)
        const cut = difference([rect], cores).sort(
          (m, n) => polygonAreaOf(n.outer) - polygonAreaOf(m.outer),
        )[0];
        if (cut)
          outline = {
            outer: cut.outer.map((q) => at(run, q.x, q.y)),
            ...(cut.holes && cut.holes.length > 0
              ? { holes: cut.holes.map((h) => h.map((q) => at(run, q.x, q.y))) }
              : {}),
          };
      }
    }
    parts.push({
      roleKey: `course/${course}/${kind === 'unit' ? 'cut' : kind}/${suffix}`,
      catalogItemId: itemId,
      transform: { position: { x: 0, y: 0, z }, rotation: TRANSFORM_IDENTITY.rotation },
      dims: { kind: 'cutUnit', outline },
      layer: 'masonry',
    });
    tally.units += 1;
  };

  // ── massing: one bar per course and run, for the picture; quantities need a finer level of detail
  if (ctx.lod === 'massing') {
    runs.forEach((run, ri) => {
      for (let c = 0; c < courses; c++) {
        const [from, to] = spanOf(ri, c);
        const corners = [
          at(run, from, -T / 2),
          at(run, to, -T / 2),
          at(run, to, T / 2),
          at(run, from, T / 2),
        ];
        parts.push({
          roleKey: `course/${c}/cut/${ri}.0`,
          catalogItemId: p.unitItem,
          transform: {
            position: { x: 0, y: 0, z: z0 + c * courseH },
            rotation: TRANSFORM_IDENTITY.rotation,
          },
          dims: { kind: 'cutUnit', outline: { outer: corners } },
          layer: 'masonry',
        });
      }
    });
    diagnostics.push({
      severity: 'info',
      code: 'MASONRY_MASSING',
      message:
        'Shown as one block per course: switch to a finer level of detail for unit counts and a material list',
    });
    return { parts, diagnostics };
  }

  // ── the units, course by course
  let envelope = 0;
  let wallLengthSum = 0;
  const beamCourses = new Set<number>();
  if (p.bondBeam && p.bondBeam.every > 0)
    for (let c = p.bondBeam.every - 1; c < courses; c += p.bondBeam.every) beamCourses.add(c);
  const lintelCourseOf = (top: number): number => Math.ceil((top - z0) / courseH - 1e-9);

  runs.forEach((run, ri) => {
    for (let c = 0; c < courses; c++) {
      const [from, to] = spanOf(ri, c);
      const z = z0 + c * courseH;
      wallLengthSum += c === 0 ? Math.max(0, to - from) : 0;
      let pieces = coursePieces({
        bond: p.bond,
        course: c,
        from,
        to,
        length: L,
        thickness: t,
        joint: j,
      });
      const lintelSpans: Array<{ from: number; to: number }> = [];
      for (const o of cutOpenings) {
        const courseBottom = c * courseH;
        const courseTop = courseBottom + unit.z;
        if (courseTop > o.bottom && courseBottom < o.top) pieces = cutGap(pieces, o.from, o.to);
        if (c === lintelCourseOf(o.top) && p.lintelItem) {
          lintelSpans.push({ from: o.from - 8 * IN, to: o.to + 8 * IN });
          pieces = cutGap(pieces, o.from - 8 * IN, o.to + 8 * IN);
        }
      }
      const tally = { units: 0, area: 0 };
      const isBeam = beamCourses.has(c) && p.bondBeam;
      pieces.forEach((piece, i) =>
        pushPiece(
          run,
          ri,
          c,
          z,
          piece,
          i,
          isBeam ? 'bondBeam' : 'unit',
          isBeam ? p.bondBeam!.item : p.unitItem,
          unit,
          tally,
        ),
      );
      // lintels over openings: whole units laid end to end across the span
      const lintel = p.lintelItem ? ctx.catalog.get(p.lintelItem)?.unit?.size : undefined;
      if (lintel)
        lintelSpans.forEach((span, s) => {
          const n = Math.max(1, Math.ceil((span.to - span.from + j) / (lintel.x + j) - 1e-9));
          const start = (span.from + span.to) / 2 - (n * (lintel.x + j) - j) / 2;
          for (let k = 0; k < n; k++) {
            const a = start + k * (lintel.x + j);
            pushPiece(
              run,
              ri,
              c,
              z,
              { a, b: a + lintel.x, orient: 'stretcher', row: 0, full: true },
              s * 100 + k,
              'lintel',
              p.lintelItem!,
              lintel,
              tally,
            );
          }
        });
      envelope += (to - from) * T * courseH;
    }
  });
  // the units' own volume, for the mortar: every course's area under the units, times a course
  // (whole and cut pieces alike: the joints are the difference between the envelope and the units)
  let solid = 0;
  for (const part of parts) {
    if (!part.roleKey.startsWith('course/')) continue;
    const item = ctx.catalog.get(part.catalogItemId)?.unit?.size;
    if (!item) continue;
    if (part.dims.kind === 'unit') solid += item.x * item.y * item.z;
    else if (part.dims.kind === 'cutUnit') {
      const o = part.dims.outline.outer;
      let a = 0;
      for (let i = 0; i < o.length; i++) {
        const q = o[i]!;
        const r = o[(i + 1) % o.length]!;
        a += q.x * r.y - r.x * q.y;
      }
      solid += Math.abs(a / 2) * item.z;
    }
  }
  const mortarVolume = Math.max(0, envelope - solid) * (p.hollow ? 0.55 : 1);
  if (mortarVolume > 0)
    parts.push({
      roleKey: 'mortar',
      catalogItemId: p.mortarItem,
      transform: { position: { x: 0, y: 0, z: z0 }, rotation: TRANSFORM_IDENTITY.rotation },
      dims: bulk(mortarVolume),
      layer: 'masonry',
    });

  // ── cap
  const top = z0 + courses * courseH;
  const capSize = p.cap ? ctx.catalog.get(p.cap.item)?.unit?.size : undefined;
  if (p.cap && capSize) {
    runs.forEach((run, ri) => {
      const [from, to] = spanOf(ri, courses);
      const caps = coursePieces({
        bond: 'stack',
        course: 0,
        from,
        to,
        length: capSize.x,
        thickness: capSize.y,
        joint: 0,
      });
      caps.forEach((piece, i) => {
        if (piece.full) {
          const centre = at(run, (piece.a + piece.b) / 2, 0);
          parts.push({
            roleKey: `cap/${ri}.${i}`,
            catalogItemId: p.cap!.item,
            transform: {
              position: { x: centre.x, y: centre.y, z: top },
              rotation: rotZ(angle(run)),
            },
            dims: { kind: 'unit' },
            layer: 'masonry',
          });
        } else {
          const w = capSize.y;
          const corners = [
            at(run, piece.a, -w / 2),
            at(run, piece.b, -w / 2),
            at(run, piece.b, w / 2),
            at(run, piece.a, w / 2),
          ];
          parts.push({
            roleKey: `cap/${ri}.${i}`,
            catalogItemId: p.cap!.item,
            transform: { position: { x: 0, y: 0, z: top }, rotation: TRANSFORM_IDENTITY.rotation },
            dims: { kind: 'cutUnit', outline: { outer: corners } },
            layer: 'masonry',
          });
        }
      });
    });
  }

  // ── footing under the wall
  if (p.footing) {
    const f = p.footing;
    const fz = z0 - f.depth;
    const bar = ctx.catalog.get(f.barItem);
    const max = longestStock(bar, 6096);
    const dia = profileSize(bar)[0];
    runs.forEach((run, ri) => {
      const a = run.a;
      const b = at(run, run.len, 0);
      parts.push({
        roleKey: `footing/${ri}`,
        catalogItemId: f.item,
        transform: { position: { x: a.x, y: a.y, z: fz }, rotation: TRANSFORM_IDENTITY.rotation },
        dims: bulk(run.len * f.width * f.depth),
        layer: 'concrete',
      });
      parts.push(
        displayLayer(
          `footing/${ri}`,
          'concrete',
          stripOutline(a, b, f.width),
          fz,
          f.depth,
          'concrete',
        ),
      );
      for (let k = 0; k < f.bars; k++) {
        const off =
          f.bars === 1 ? 0 : (k / (f.bars - 1) - 0.5) * Math.max(0, f.width - 2 * f.cover);
        splitRun(run.len, max, dia * 40).forEach(([s0, e0], i) => {
          const z = fz + f.cover;
          parts.push({
            roleKey: `rebar/footing/${k}/${ri}.${i}`,
            catalogItemId: f.barItem,
            transform: placeLinear({ ...at(run, s0, off), z }, { ...at(run, e0, off), z })
              .transform,
            dims: { kind: 'linear', length: e0 - s0 },
            layer: 'reinforcement',
          });
        });
      }
    });
  }

  // ── reinforcement and grout
  let groutVolume = 0;
  const rf = p.reinforcement;
  if (rf) {
    const bar = ctx.catalog.get(rf.verticalItem);
    const max = longestStock(bar, 6096);
    const dia = profileSize(bar)[0];
    const barTop = top - j;
    const coreFraction = coreFractionOf(hollowSpec, L, t) ?? p.coreFraction;
    const cellArea = (p.hollow ? coreFraction * L * t : L * t) / 2; // two cells to a unit
    let bars = 0;
    runs.forEach((run, ri) => {
      const inset = Math.min(T, run.len / 4);
      const usable = Math.max(0, run.len - 2 * inset);
      const n = usable < 1 ? 1 : Math.ceil(usable / rf.verticalSpacing - 1e-9) + 1;
      for (let k = 0; k < n; k++) {
        let u = n === 1 ? run.len / 2 : inset + (usable * k) / (n - 1);
        if (p.hollow && p.bond !== 'flemish' && p.bond !== 'english') {
          // a bar goes down a core: the cores of a hollow unit sit a quarter of the way in from each end, so every half unit along
          const pitch = (L + j) / 2;
          const origin = spanOf(ri, 0)[0] + (L + j) / 4;
          u = origin + Math.round((u - origin) / pitch) * pitch;
          u = Math.min(Math.max(u, origin), Math.max(origin, run.len - (L + j) / 4));
        }
        const bottom = p.footing ? z0 - p.footing.depth + p.footing.cover : z0 - rf.embed;
        const pt = at(run, u, 0);
        splitRun(barTop - bottom, max, dia * 40).forEach(([s, e], i) => {
          parts.push({
            roleKey: `rebar/vertical/${ri}.${k}${i > 0 ? `.${i}` : ''}`,
            catalogItemId: rf.verticalItem,
            transform: placeLinear(
              { x: pt.x, y: pt.y, z: bottom + s },
              { x: pt.x, y: pt.y, z: bottom + e },
            ).transform,
            dims: { kind: 'linear', length: e - s },
            layer: 'reinforcement',
          });
        });
        bars++;
      }
    });
    if (rf.groutFill === 'reinforcedCells') groutVolume += bars * cellArea * (barTop - z0);
    if (rf.groutFill === 'all')
      groutVolume +=
        (p.hollow ? (coreFractionOf(hollowSpec, L, t) ?? p.coreFraction) : 1) *
        Math.max(0, wallLengthSum) *
        T *
        (barTop - z0);
  }
  if (p.bondBeam && p.bondBeam.every > 0 && beamCourses.size > 0) {
    const bar = ctx.catalog.get(p.bondBeam.barItem);
    const max = longestStock(bar, 6096);
    const dia = profileSize(bar)[0];
    runs.forEach((run, ri) => {
      for (const c of beamCourses) {
        const z = z0 + c * courseH + unit.z / 2;
        const [from, to] = spanOf(ri, c);
        splitRun(to - from, max, dia * 40).forEach(([s, e], i) => {
          parts.push({
            roleKey: `rebar/beam/${c}/${ri}.${i}`,
            catalogItemId: p.bondBeam!.barItem,
            transform: placeLinear({ ...at(run, from + s, 0), z }, { ...at(run, from + e, 0), z })
              .transform,
            dims: { kind: 'linear', length: e - s },
            layer: 'reinforcement',
          });
        });
        // the channel of a bond beam is filled: half the unit's plan area, the unit's height
        groutVolume += (to - from) * (T * 0.5) * unit.z * (p.hollow ? 1 : 0.5);
      }
    });
  }
  if (rf && groutVolume > 0)
    parts.push({
      roleKey: 'grout',
      catalogItemId: rf.groutItem,
      transform: { position: { x: 0, y: 0, z: z0 }, rotation: TRANSFORM_IDENTITY.rotation },
      dims: bulk(groutVolume),
      layer: 'masonry',
    });
  // the two faces of each run, for paint, stucco, brick or stone veneer (block basement walls are painted or faced like any other)
  const surfaces: GeneratedSurface[] = [];
  const TURN_LEFT = { x: 0, y: Math.SQRT1_2, z: Math.SQRT1_2, w: 0 };
  const TURN_RIGHT = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
  runs.forEach((run, r) => {
    const sub = runs.length === 1 ? '' : `/${r}`;
    const a = angle(run);
    const frame = {
      position: { x: run.a.x, y: run.a.y, z: z0 },
      rotation: { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) },
    };
    const box = (x0: number, x1: number, y0: number, y1: number) => [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
    const holes = cutOpenings.map((o) => box(o.from, o.to, o.bottom, Math.min(o.top, built)));
    const mirror = (pts: Array<{ x: number; y: number }>) =>
      pts.map((q) => ({ x: -q.x, y: q.y })).reverse();
    surfaces.push({
      id: `left${sub}`,
      label: 'Face (left of the path)',
      kind: 'wall',
      side: 'interior',
      outline: {
        outer: mirror(box(0, run.len, 0, built)),
        ...(holes.length ? { holes: holes.map(mirror) } : {}),
      },
      transform: composeTransforms(frame, {
        position: { x: 0, y: T / 2, z: 0 },
        rotation: TURN_LEFT,
      }),
    });
    surfaces.push({
      id: `right${sub}`,
      label: 'Face (right of the path)',
      kind: 'wall',
      side: 'exterior',
      outline: { outer: box(0, run.len, 0, built), ...(holes.length ? { holes } : {}) },
      transform: composeTransforms(frame, {
        position: { x: 0, y: -T / 2, z: 0 },
        rotation: TURN_RIGHT,
      }),
    });
  });
  return { parts, diagnostics, surfaces };
}

export const masonryWallDefinition: AssemblyDefinition<MasonryWallParams> = {
  type: 'masonryWall',
  version: 1,
  paramsSchema: MasonryWallParams as z.ZodType<MasonryWallParams, unknown>,
  migrations: [],
  defaults: () =>
    MasonryWallParams.parse({
      path: [
        { x: 0, y: 0 },
        { x: 3048, y: 0 },
      ],
    }),
  generate: generateMasonryWall,
  footprint: (p) => {
    const poly = bandAroundPath(p.closed ? [...p.path, p.path[0]!] : p.path, 4 * IN)[0];
    return poly ? { outer: poly.outer.map((q) => ({ x: q.x, y: q.y })) } : undefined;
  },
};
