import { arcPoints, bulgeToArc, type Arc } from '@homecad/geometry';

export interface DxfPolyline {
  readonly pts: ReadonlyArray<{ readonly x: number; readonly y: number }>;
  readonly closed: boolean;
  /** The DXF layer it was on. */
  readonly layer: string;
}

export interface DxfImport {
  readonly polylines: readonly DxfPolyline[];
  /** Millimetres per drawing unit that was applied (from the file's units, or the one assumed). */
  readonly mmPerUnit: number;
  /** Things the file had that were skipped (splines, text, hatches…), by name, with counts. */
  readonly skipped: Readonly<Record<string, number>>;
  readonly warnings: readonly string[];
}

/** `$INSUNITS` codes to millimetres. */
const UNIT_MM: Readonly<Record<number, number>> = {
  1: 25.4,
  2: 304.8,
  4: 1,
  5: 10,
  6: 1000,
  3: 1_609_344,
  10: 914.4,
};
const RAD = Math.PI / 180;

interface Pair {
  readonly code: number;
  readonly value: string;
}

function pairs(text: string): Pair[] {
  const lines = text.split(/\r\n|\r|\n/);
  const out: Pair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number.parseInt(lines[i]!.trim(), 10);
    if (Number.isNaN(code)) continue;
    out.push({ code, value: lines[i + 1]!.trim() });
  }
  return out;
}

const num = (g: Pair[], code: number, fallback = 0): number => {
  const p = g.find((x) => x.code === code);
  return p ? Number(p.value) : fallback;
};
const str = (g: Pair[], code: number, fallback = ''): string =>
  g.find((x) => x.code === code)?.value ?? fallback;

/** Splits the entity section into groups: one per entity, starting at each code-0 pair. */
function entities(all: Pair[]): Pair[][] {
  let i = all.findIndex((p) => p.code === 2 && p.value === 'ENTITIES');
  if (i < 0) return [];
  i++;
  const out: Pair[][] = [];
  let cur: Pair[] | null = null;
  for (; i < all.length; i++) {
    const p = all[i]!;
    if (p.code === 0) {
      if (p.value === 'ENDSEC') break;
      cur = [p];
      out.push(cur);
    } else cur?.push(p);
  }
  return out;
}

/** A run of vertices with bulges (arcs between them) as plain points. */
function flatten(
  verts: Array<{ x: number; y: number; bulge: number }>,
  closed: boolean,
  tol: number,
): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  const n = closed ? verts.length : verts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = verts[i]!;
    const b = verts[(i + 1) % verts.length]!;
    out.push({ x: a.x, y: a.y });
    if (a.bulge !== 0) {
      const arc = bulgeToArc(a, b, a.bulge);
      if (arc) out.push(...arcPoints(arc, tol).slice(0, -1));
    }
  }
  if (!closed && verts.length > 0)
    out.push({ x: verts[verts.length - 1]!.x, y: verts[verts.length - 1]!.y });
  return out;
}

/**
 * Reads the geometry of an ASCII DXF as lines in millimetres: LINE, LWPOLYLINE, POLYLINE, ARC and CIRCLE (arcs flattened).
 * Splines, text, hatches and blocks are counted and skipped. Units come from `$INSUNITS`; with none, `assumeUnit` is used
 * (a survey in feet is the usual case, so the default is feet).
 */
export function parseDxf(
  text: string,
  options: { assumeUnit?: 'in' | 'ft' | 'mm' | 'm'; tolerance?: number } = {},
): DxfImport {
  const all = pairs(text);
  const warnings: string[] = [];
  if (all.length === 0 || !all.some((p) => p.code === 0 && p.value === 'SECTION'))
    return {
      polylines: [],
      mmPerUnit: 1,
      skipped: {},
      warnings: ['This does not look like an ASCII DXF file (binary DXF is not supported).'],
    };
  const header = all.findIndex((p) => p.code === 9 && p.value === '$INSUNITS');
  const code = header >= 0 ? Number(all[header + 1]?.value) : NaN;
  const assume = { in: 25.4, ft: 304.8, mm: 1, m: 1000 }[options.assumeUnit ?? 'ft'];
  const mm = UNIT_MM[code] ?? assume;
  if (UNIT_MM[code] === undefined)
    warnings.push(
      `The file does not say what its units are: assumed ${options.assumeUnit ?? 'feet'}. Check the scale.`,
    );
  const tol = (options.tolerance ?? 20) / mm;
  const polylines: DxfPolyline[] = [];
  const skipped: Record<string, number> = {};
  const push = (pts: Array<{ x: number; y: number }>, closed: boolean, layer: string): void => {
    if (pts.length >= 2)
      polylines.push({ pts: pts.map((p) => ({ x: p.x * mm, y: p.y * mm })), closed, layer });
  };
  const ents = entities(all);
  for (let i = 0; i < ents.length; i++) {
    const e = ents[i]!;
    const kind = e[0]!.value;
    const layer = str(e, 8, '0');
    switch (kind) {
      case 'LINE':
        push(
          [
            { x: num(e, 10), y: num(e, 20) },
            { x: num(e, 11), y: num(e, 21) },
          ],
          false,
          layer,
        );
        break;
      case 'LWPOLYLINE': {
        const verts: Array<{ x: number; y: number; bulge: number }> = [];
        for (const p of e) {
          if (p.code === 10) verts.push({ x: Number(p.value), y: 0, bulge: 0 });
          else if (p.code === 20 && verts.length) verts[verts.length - 1]!.y = Number(p.value);
          else if (p.code === 42 && verts.length) verts[verts.length - 1]!.bulge = Number(p.value);
        }
        const closed = (num(e, 70) & 1) === 1;
        push(flatten(verts, closed, tol), closed, layer);
        break;
      }
      case 'POLYLINE': {
        // vertices follow as their own entities until SEQEND
        const verts: Array<{ x: number; y: number; bulge: number }> = [];
        while (i + 1 < ents.length && ents[i + 1]![0]!.value === 'VERTEX') {
          i++;
          const v = ents[i]!;
          verts.push({ x: num(v, 10), y: num(v, 20), bulge: num(v, 42) });
        }
        if (i + 1 < ents.length && ents[i + 1]![0]!.value === 'SEQEND') i++;
        const closed = (num(e, 70) & 1) === 1;
        push(flatten(verts, closed, tol), closed, layer);
        break;
      }
      case 'ARC': {
        const start = num(e, 50) * RAD;
        let end = num(e, 51) * RAD;
        if (end <= start) end += 2 * Math.PI;
        const arc: Arc = {
          center: { x: num(e, 10), y: num(e, 20) },
          radius: num(e, 40),
          start,
          sweep: end - start,
        };
        push(
          [
            {
              x: arc.center.x + arc.radius * Math.cos(start),
              y: arc.center.y + arc.radius * Math.sin(start),
            },
            ...arcPoints(arc, tol),
          ],
          false,
          layer,
        );
        break;
      }
      case 'CIRCLE': {
        const arc: Arc = {
          center: { x: num(e, 10), y: num(e, 20) },
          radius: num(e, 40),
          start: 0,
          sweep: 2 * Math.PI,
        };
        push(arcPoints(arc, tol).slice(0, -1), true, layer);
        break;
      }
      case 'VERTEX':
      case 'SEQEND':
      case 'ENDSEC':
        break;
      default:
        skipped[kind] = (skipped[kind] ?? 0) + 1;
    }
  }
  if (polylines.length === 0) warnings.push('No lines were found in the file.');
  return { polylines, mmPerUnit: mm, skipped, warnings };
}
