import type { Diagnostic } from '@homecad/core';

/** One size of sheet you can buy. `width` runs across the sheet, `length` along its grain. */
export interface SheetOption {
  readonly variantId: string;
  readonly width: number;
  readonly length: number;
  readonly price?: number;
}

export interface PieceRequest {
  readonly id: string;
  /** Across the sheet (x) when not turned. */
  readonly width: number;
  /** Along the sheet (y) when not turned. */
  readonly height: number;
  /** Plywood grain: only sheets with no grain may turn pieces 90°. */
  readonly canRotate: boolean;
  readonly label?: string;
}

export interface PlacedPiece {
  readonly id: string;
  readonly label?: string;
  readonly x: number;
  readonly y: number;
  /** The size as placed (swapped when rotated). */
  readonly width: number;
  readonly height: number;
  readonly rotated: boolean;
}

export interface PlannedSheet {
  readonly variantId: string;
  readonly width: number;
  readonly length: number;
  readonly price?: number;
  readonly placements: readonly PlacedPiece[];
  /** Area of the pieces over area of the sheet, 0…1. */
  readonly utilization: number;
  /** One piece that is the whole sheet: needs no nesting. */
  readonly full: boolean;
}

export interface SheetPlan {
  readonly sheets: readonly PlannedSheet[];
  readonly unplaceable: readonly PieceRequest[];
  readonly cost: number | undefined;
  /** Total of the pieces' areas over the total of the sheets' areas. */
  readonly utilization: number;
  readonly warnings: readonly Diagnostic[];
}

export interface NestOptions {
  /** Saw blade, mm: left between neighbouring pieces. */
  readonly kerf: number;
}

interface Free {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Open {
  option: SheetOption;
  free: Free[];
  placements: PlacedPiece[];
}

const EPS = 1e-6;
const SAME = 1; // mm: a piece this close to the sheet size is a whole sheet

/**
 * Nests rectangles on sheets for cutting with a saw (material-lists-and-cutlists.md §5): every cut runs the full length of the
 * piece it divides (a *guillotine* layout). Best-short-side-fit: each piece goes where it leaves the least room beside it,
 * biggest pieces first; the leftover is split along the shorter leftover side. Pieces may turn only when they `canRotate`.
 * Whole sheets are set aside without nesting. Deterministic.
 */
export function nestSheets(
  requests: readonly PieceRequest[],
  options: readonly SheetOption[],
  opts: NestOptions,
): SheetPlan {
  const kerf = Math.max(0, opts.kerf);
  const warnings: Diagnostic[] = [];
  const unplaceable: PieceRequest[] = [];

  const sizes = [...options].filter((o) => o.width > 0 && o.length > 0);
  // the size to buy: the cheapest per area among those that can hold every piece, else the biggest
  const holds = (o: SheetOption, p: PieceRequest): boolean =>
    (p.width <= o.width + EPS && p.height <= o.length + EPS) ||
    (p.canRotate && p.height <= o.width + EPS && p.width <= o.length + EPS);
  const allHold = sizes.filter((o) => requests.every((p) => holds(o, p)));
  const pool = allHold.length > 0 ? allHold : sizes;
  const rate = (o: SheetOption): number =>
    o.price !== undefined ? o.price / (o.width * o.length) : -(o.width * o.length);
  const option = [...pool].sort(
    (a, b) => rate(a) - rate(b) || a.variantId.localeCompare(b.variantId),
  )[0];

  const todo: PieceRequest[] = [];
  for (const p of requests) {
    if (!option || !holds(option, p)) {
      unplaceable.push(p);
      warnings.push({
        severity: 'error',
        code: 'BOM_PIECE_EXCEEDS_SHEET',
        message: `${p.label ?? p.id}: ${Math.round(p.width)} × ${Math.round(p.height)} mm does not fit on a sheet`,
        entityId: p.id,
      });
    } else todo.push(p);
  }

  const planned: PlannedSheet[] = [];
  const nest: PieceRequest[] = [];
  for (const p of todo) {
    const o = option!;
    const whole =
      (Math.abs(p.width - o.width) < SAME && Math.abs(p.height - o.length) < SAME) ||
      (p.canRotate && Math.abs(p.height - o.width) < SAME && Math.abs(p.width - o.length) < SAME);
    if (whole) {
      const rotated = !(Math.abs(p.width - o.width) < SAME && Math.abs(p.height - o.length) < SAME);
      planned.push({
        variantId: o.variantId,
        width: o.width,
        length: o.length,
        ...(o.price !== undefined ? { price: o.price } : {}),
        placements: [
          {
            id: p.id,
            ...(p.label !== undefined ? { label: p.label } : {}),
            x: 0,
            y: 0,
            width: rotated ? p.height : p.width,
            height: rotated ? p.width : p.height,
            rotated,
          },
        ],
        utilization: Math.min(1, (p.width * p.height) / (o.width * o.length)),
        full: true,
      });
    } else nest.push(p);
  }

  nest.sort(
    (a, b) =>
      b.width * b.height - a.width * a.height ||
      Math.max(b.width, b.height) - Math.max(a.width, a.height) ||
      a.id.localeCompare(b.id),
  );
  const sheets: Open[] = [];
  const fresh = (): Open => {
    const o = option!;
    // the sheet is a little bigger than it is, by one kerf: every piece is padded by a kerf, and the last one against an edge needs none
    const s: Open = {
      option: o,
      free: [{ x: 0, y: 0, w: o.width + kerf, h: o.length + kerf }],
      placements: [],
    };
    sheets.push(s);
    return s;
  };

  for (const piece of nest) {
    let best: { sheet: Open; index: number; rotated: boolean; score: number; area: number } | null =
      null;
    for (const sheet of sheets)
      for (let i = 0; i < sheet.free.length; i++)
        for (const rotated of piece.canRotate ? [false, true] : [false]) {
          const w = (rotated ? piece.height : piece.width) + kerf;
          const h = (rotated ? piece.width : piece.height) + kerf;
          const f = sheet.free[i]!;
          if (w > f.w + EPS || h > f.h + EPS) continue;
          const score = Math.min(f.w - w, f.h - h);
          const area = f.w * f.h;
          if (
            !best ||
            score < best.score - EPS ||
            (Math.abs(score - best.score) <= EPS && area < best.area)
          )
            best = { sheet, index: i, rotated, score, area };
        }
    if (!best) {
      const sheet = fresh();
      const w0 = piece.width + kerf;
      const h0 = piece.height + kerf;
      const rotated = !(w0 <= sheet.free[0]!.w + EPS && h0 <= sheet.free[0]!.h + EPS);
      best = { sheet, index: 0, rotated, score: 0, area: 0 };
    }
    place(best.sheet, best.index, piece, best.rotated, kerf);
  }

  for (const s of sheets) {
    const o = s.option;
    const used = s.placements.reduce((sum, p) => sum + p.width * p.height, 0);
    planned.push({
      variantId: o.variantId,
      width: o.width,
      length: o.length,
      ...(o.price !== undefined ? { price: o.price } : {}),
      placements: s.placements,
      utilization: used / (o.width * o.length),
      full: false,
    });
  }

  const area = (s: PlannedSheet): number => s.width * s.length;
  const pieceArea = planned.reduce((sum, s) => sum + s.utilization * area(s), 0);
  return {
    sheets: planned,
    unplaceable,
    cost: planned.every((s) => s.price !== undefined)
      ? planned.reduce((sum, s) => sum + s.price!, 0)
      : undefined,
    utilization:
      planned.length === 0 ? 0 : pieceArea / planned.reduce((sum, s) => sum + area(s), 0),
    warnings,
  };
}

function place(
  sheet: Open,
  index: number,
  piece: PieceRequest,
  rotated: boolean,
  kerf: number,
): void {
  const f = sheet.free[index]!;
  const w = rotated ? piece.height : piece.width;
  const h = rotated ? piece.width : piece.height;
  sheet.placements.push({
    id: piece.id,
    ...(piece.label !== undefined ? { label: piece.label } : {}),
    x: f.x,
    y: f.y,
    width: w,
    height: h,
    rotated,
  });
  const pw = w + kerf;
  const ph = h + kerf;
  const leftW = f.w - pw;
  const leftH = f.h - ph;
  sheet.free.splice(index, 1);
  const next: Free[] =
    leftW < leftH
      ? [
          { x: f.x + pw, y: f.y, w: leftW, h: ph }, // beside the piece
          { x: f.x, y: f.y + ph, w: f.w, h: leftH }, // below, full width
        ]
      : [
          { x: f.x + pw, y: f.y, w: leftW, h: f.h }, // beside, full height
          { x: f.x, y: f.y + ph, w: pw, h: leftH }, // below the piece
        ];
  // leftovers thinner than a saw cut are scrap
  for (const r of next) if (r.w > kerf + EPS && r.h > kerf + EPS) sheet.free.push(r);
}
