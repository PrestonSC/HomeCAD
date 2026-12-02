import {
  mat4TransformDirection,
  mat4TransformPoint,
  quatFromBasis,
  type CatalogItem,
  type Part,
  type Vec3,
} from '@homecad/core';
import { pointInPolygon } from './polygon';
import { resolvePart, type ItemLookup, type ResolvedPart } from './resolved-part';

const MM_PER_IN = 25.4;
const MM2_PER_SQFT = 92_903.04;
/** How thick the framing a nail is driven through at the end of a board is: a 2x joist. */
const FRAMING_T = 38.1;

/** The suffix that marks a drawn fastener: `<part id>~f<rule>.<n>`. Picking one picks the part it holds. */
export const FASTENER_MARK = '~f';
export const baseIdOf = (id: string): string => {
  const i = id.indexOf(FASTENER_MARK);
  return i < 0 ? id : id.slice(0, i);
};

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};

/** How many fasteners a rule puts in a part (the same counting the material list does, for display). */
function countFor(
  p: ResolvedPart,
  rule: { pattern: string; value: number },
  w: number,
  h: number,
): number {
  switch (rule.pattern) {
    case 'count':
      return rule.value;
    case 'perJoint':
      return rule.value * (p.dims.kind === 'linear' ? 2 : p.dims.kind === 'sheet' ? 4 : 1);
    case 'perInch':
      return (rule.value * (p.dims.kind === 'linear' ? w : 2 * (w + h))) / MM_PER_IN;
    case 'perSqFt':
      return (rule.value * w * h) / MM2_PER_SQFT;
    default:
      return 0;
  }
}

/**
 * Screw spots for a drywall sheet, to GA-216 / IRC R702.3.5: along the edges every 8 in and 3/8 in in from them, and across the field
 * every `fieldIn` (16 in on walls, 12 in on ceilings). Sheet-local coordinates, centred on the sheet's middle.
 */
export function drywallScrewSpots(w: number, h: number, fieldIn: number): Array<[number, number]> {
  const inset = (3 / 8) * MM_PER_IN;
  const x0 = -w / 2 + inset;
  const x1 = w / 2 - inset;
  const y0 = -h / 2 + inset;
  const y1 = h / 2 - inset;
  const along = (a: number, b: number, step: number): number[] => {
    const n = Math.max(1, Math.ceil((b - a) / step));
    return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  };
  const out: Array<[number, number]> = [];
  const edge = 8 * MM_PER_IN;
  for (const x of along(x0, x1, edge)) out.push([x, y0], [x, y1]);
  for (const y of along(y0, y1, edge).slice(1, -1)) out.push([x0, y], [x1, y]);
  const step = fieldIn * MM_PER_IN;
  for (const y of along(y0, y1, step).slice(1, -1))
    for (const x of along(x0, x1, step).slice(1, -1)) out.push([x, y]);
  return out;
}

/**
 * Nail or screw spots for a sheet fastened to known framing: down each stud that stands behind it (every 6 in at an edge, 12 in in the
 * field; 8 and 16 in for drywall screws), and along each plate, header or sill the sheet's edge meets. Only where the sheet really is
 * and where the framing really stands, so nothing is driven into an opening or a box cut-out. Sheet-local coordinates.
 */
export function supportedSpots(
  outline: {
    outer: ReadonlyArray<{ x: number; y: number }>;
    holes?: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>> | undefined;
  },
  supports: {
    x: ReadonlyArray<{ at: number; from: number; to: number }>;
    y: ReadonlyArray<{ at: number; from: number; to: number }>;
  },
  edgeIn: number,
  fieldIn: number,
): Array<[number, number]> {
  const xs = outline.outer.map((q) => q.x);
  const ys = outline.outer.map((q) => q.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const poly = {
    outer: outline.outer.map((q) => ({ ...q })),
    ...(outline.holes ? { holes: outline.holes.map((h) => h.map((q) => ({ ...q }))) } : {}),
  };
  // fasteners stay 3/8 in back from an edge, and 3/8 in from the edge of any hole
  const inset = (3 / 8) * MM_PER_IN;
  const ok = (x: number, y: number): boolean =>
    pointInPolygon({ x, y }, poly) &&
    [
      [inset, 0],
      [-inset, 0],
      [0, inset],
      [0, -inset],
    ].every(([dx, dy]) => pointInPolygon({ x: x + dx!, y: y + dy! }, poly));
  const out: Array<[number, number]> = [];
  const seen = new Set<string>();
  const add = (x: number, y: number): void => {
    const key = `${Math.round(x / 4)},${Math.round(y / 4)}`;
    if (seen.has(key) || !ok(x, y)) return;
    seen.add(key);
    out.push([x, y]);
  };
  const run = (a: number, b: number, step: number): number[] => {
    if (b - a < 1) return [(a + b) / 2];
    const n = Math.max(1, Math.ceil((b - a) / step));
    return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  };
  for (const s of supports.x) {
    if (s.at < x0 - 1 || s.at > x1 + 1) continue;
    // a stud under the sheet's own edge takes the closer spacing
    const edge = Math.min(Math.abs(s.at - x0), Math.abs(s.at - x1)) < 30;
    const step = (edge ? edgeIn : fieldIn) * MM_PER_IN;
    for (const y of run(Math.max(s.from, y0), Math.min(s.to, y1), step)) {
      // a stud's centre line, kept inside the sheet at its edge
      const x = Math.min(Math.max(s.at, x0 + inset), x1 - inset);
      add(x, y);
    }
  }
  for (const s of supports.y) {
    if (s.at < y0 - 1 || s.at > y1 + 1) continue;
    const step = edgeIn * MM_PER_IN;
    for (const x of run(Math.max(s.from, x0), Math.min(s.to, x1), step)) add(x, s.at);
  }
  return out;
}

/** True for the drywall screws the code pattern applies to. */
const isDrywallScrew = (id: string): boolean => id.includes('screw.drywall');

/**
 * The fasteners a part's rules call for, as drawable units standing on its top face, so a deck can show its screws. For display
 * only: the material list counts from the rules, not from these. A linear part gets two rows down its length; a sheet or unit a
 * grid over its face. At most `limit` are made for one part.
 */
export function fastenerInstances(
  part: ResolvedPart,
  lookup: ItemLookup,
  limit = 400,
): ResolvedPart[] {
  const rules = part.fastening?.rules ?? [];
  if (rules.length === 0 || !part.drawn) return [];
  const { min, max } = part.localBounds;
  const w = max.x - min.x;
  const h = max.y - min.y;
  const m = part.worldTransform;
  const x = norm(mat4TransformDirection(m, { x: 1, y: 0, z: 0 }));
  const y = norm(mat4TransformDirection(m, { x: 0, y: 1, z: 0 }));
  const z = norm(mat4TransformDirection(m, { x: 0, y: 0, z: 1 }));
  const rotation = quatFromBasis(x, y, z);
  const out: ResolvedPart[] = [];
  rules.forEach((rule, r) => {
    const item: CatalogItem | undefined = lookup(rule.catalogItemId);
    const size = item?.unit?.size;
    if (!item || !size) return;
    const n = Math.min(limit, Math.max(0, Math.round(countFor(part, rule, w, h))));
    let spots: Array<[number, number]> = [];
    const supports = part.fastening?.supports;
    if (part.dims.kind === 'sheet' && supports) {
      // into the framing behind the sheet: studs and plates, where the sheet is
      const drywall = isDrywallScrew(rule.catalogItemId);
      spots = supportedSpots(part.dims.outline, supports, drywall ? 8 : 6, drywall ? 16 : 12).slice(
        0,
        limit,
      );
    } else if (part.dims.kind === 'sheet' && isDrywallScrew(rule.catalogItemId)) {
      // the code pattern; ceilings (denser rule) get 12 in in the field, walls 16 in
      const cx = (min.x + max.x) / 2;
      const cy = (min.y + max.y) / 2;
      spots = drywallScrewSpots(w, h, rule.value >= 1.6 ? 12 : 16)
        .slice(0, limit)
        .map(([a, b]) => [cx + a, cy + b]);
    } else if (part.dims.kind === 'linear' && part.fastening?.drive === 'ends') {
      // driven through the framing at each end into the end of the board: drawn lying along the board, heads out
      const rows = Math.max(1, Math.round(n / 2));
      const ends: Array<[number, number]> = [
        [min.x, -1],
        [max.x, 1],
      ];
      for (const [ex, sign] of ends)
        for (let j = 0; j < rows; j++) {
          const ly = rows === 1 ? 0 : (-h / 4) * (1 - (2 * j) / (rows - 1));
          const base = ex + sign * (FRAMING_T + 2 - size.z);
          const zz = norm(mat4TransformDirection(m, { x: sign, y: 0, z: 0 }));
          const yy = sign > 0 ? z : { x: -z.x, y: -z.y, z: -z.z };
          const pos = mat4TransformPoint(m, { x: base, y: ly, z: (min.z + max.z) / 2 });
          const f = resolvePart(
            {
              id: `${part.id}${FASTENER_MARK}${r}.e${ends.findIndex((e) => e[0] === ex)}${j}`,
              phaseCreatedId: part.phaseCreatedId,
              phaseDemolishedId: part.phaseDemolishedId,
              catalogItemId: item.id,
              transform: { position: pos, rotation: quatFromBasis(y, yy, zz) },
              dims: { kind: 'unit' },
              ops: [],
            } as Part,
            item,
          );
          out.push({
            ...f,
            source: 'generated',
            ...(part.assemblyId ? { assemblyId: part.assemblyId } : {}),
            optionId: part.optionId,
          });
        }
      return;
    } else if (part.dims.kind === 'linear' && supports && supports.x.length > 0) {
      // over the joists the board crosses: the rows across its width the framing asks for, or one on the middle (a clip), or two near
      // the edges, at each
      const rowsAt = supports.y.length > 0 ? supports.y.map((q) => q.at) : null;
      const per = Math.max(1, Math.round(n / supports.x.length));
      const edge = Math.max(0, h / 2 - 22);
      for (const sx of supports.x)
        if (rowsAt) for (const ry of rowsAt) spots.push([min.x + sx.at, ry]);
        else
          for (let j = 0; j < Math.min(per, 2); j++)
            spots.push([min.x + sx.at, per === 1 ? 0 : j === 0 ? -edge : edge]);
    } else if (part.dims.kind === 'linear') {
      const cols = Math.ceil(n / 2);
      for (let i = 0; i < n; i++) {
        const col = i >> 1;
        const single = n % 2 === 1 && i === n - 1;
        spots.push([min.x + ((col + 0.5) / cols) * w, single ? 0 : i % 2 === 0 ? -h / 4 : h / 4]);
      }
    } else {
      const cols = Math.max(1, Math.ceil(Math.sqrt((n * w) / Math.max(h, 1))));
      const rows = Math.max(1, Math.ceil(n / cols));
      for (let i = 0; i < n; i++)
        spots.push([
          min.x + (((i % cols) + 0.5) / cols) * w,
          min.y + ((Math.floor(i / cols) + 0.5) / rows) * h,
        ]);
    }
    spots.forEach(([lx, ly], k) => {
      // the head sits just proud of the face; the rest of the fastener is inside the part
      const position = mat4TransformPoint(m, { x: lx, y: ly, z: max.z - size.z + 2 });
      const f = resolvePart(
        {
          id: `${part.id}${FASTENER_MARK}${r}.${k}`,
          phaseCreatedId: part.phaseCreatedId,
          phaseDemolishedId: part.phaseDemolishedId,
          catalogItemId: item.id,
          transform: { position, rotation },
          dims: { kind: 'unit' },
          ops: [],
        } as Part,
        item,
      );
      out.push({
        ...f,
        source: 'generated',
        ...(part.assemblyId ? { assemblyId: part.assemblyId } : {}),
        optionId: part.optionId,
      });
    });
  });
  return out;
}
