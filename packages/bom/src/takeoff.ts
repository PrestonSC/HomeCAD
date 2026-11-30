import type { CatalogResolver } from '@homecad/catalog';
import type { CatalogItem, Diagnostic } from '@homecad/core';
import type { ResolvedPart } from '@homecad/geometry';

const MM_PER_IN = 25.4;
const MM2_PER_SQFT = 304.8 * 304.8;

/** Where a quantity comes from, for the "used in" list of a line. */
export interface Usage {
  readonly assemblyId?: string;
  readonly count: number;
}

export interface LinearDemand {
  readonly itemId: string;
  /** Every piece that must be cut, longest first. */
  readonly cuts: ReadonlyArray<{
    readonly partId: string;
    readonly length: number;
    readonly assemblyId?: string;
  }>;
}

export interface SheetPiece {
  readonly partId: string;
  /** Bounding rectangle of the outline, mm. Odd shapes are placed by this rectangle (conservative). */
  readonly width: number;
  readonly height: number;
  /** May be turned 90°: only for sheets with no grain. */
  readonly canRotate: boolean;
  readonly assemblyId?: string;
}
export interface SheetDemand {
  readonly itemId: string;
  readonly pieces: readonly SheetPiece[];
}

export interface CountDemand {
  readonly itemId: string;
  /** Pieces needed (fractional for rules like "0.5 per inch": rounded up when purchased). */
  readonly count: number;
  readonly usage: readonly Usage[];
}

export interface QuantityDemand {
  readonly itemId: string;
  /** mm³ for bulk, mm² for coverage. */
  readonly quantity: number;
  readonly usage: readonly Usage[];
}

export interface Takeoff {
  readonly linear: readonly LinearDemand[];
  readonly sheets: readonly SheetDemand[];
  /** Whole units placed or generated: bricks, pavers, hand-placed screws. Cut pieces count one each. */
  readonly units: readonly CountDemand[];
  /** Fasteners implied by `fastening` rules (not drawn). */
  readonly fasteners: readonly CountDemand[];
  readonly bulk: readonly QuantityDemand[];
  readonly coverage: readonly QuantityDemand[];
  readonly warnings: readonly Diagnostic[];
}

type Bucket = Map<string, Map<string | undefined, number>>;
const bump = (b: Bucket, itemId: string, assemblyId: string | undefined, by: number): void => {
  let m = b.get(itemId);
  if (!m) b.set(itemId, (m = new Map()));
  m.set(assemblyId, (m.get(assemblyId) ?? 0) + by);
};
const usageOf = (m: Map<string | undefined, number>): Usage[] =>
  [...m]
    .map(([assemblyId, count]) => ({ ...(assemblyId !== undefined ? { assemblyId } : {}), count }))
    .sort((a, b) => (a.assemblyId ?? '').localeCompare(b.assemblyId ?? ''));
const total = (m: Map<string | undefined, number>): number =>
  [...m.values()].reduce((s, n) => s + n, 0);

const extent = (p: ResolvedPart, axis: 'x' | 'y' | 'z'): number =>
  p.localBounds.max[axis] - p.localBounds.min[axis];

/** How many joints a part has, for "per joint" fastening: a board has two ends, a sheet four corners, a unit one. */
export function jointsOf(p: ResolvedPart): number {
  switch (p.dims.kind) {
    case 'linear':
      return 2;
    case 'sheet':
    case 'cutUnit':
      return 4;
    default:
      return 1;
  }
}

/** The quantity a fastening rule multiplies, for one part. */
export function fastenerCount(
  p: ResolvedPart,
  rule: { pattern: 'perInch' | 'perJoint' | 'perSqFt' | 'count'; value: number },
): number {
  switch (rule.pattern) {
    case 'count':
      return rule.value;
    case 'perJoint':
      return rule.value * jointsOf(p);
    case 'perInch': {
      // along the length of a board, round the edge of a sheet
      const w = extent(p, 'x');
      const h = extent(p, 'y');
      const mm = p.dims.kind === 'linear' ? w : 2 * (w + h);
      return (rule.value * mm) / MM_PER_IN;
    }
    case 'perSqFt': {
      // the face you see: length × width of a board, the outline's rectangle of a sheet
      return (rule.value * extent(p, 'x') * extent(p, 'y')) / MM2_PER_SQFT;
    }
  }
}

const near = (a: number, b: number): boolean => Math.abs(a - b) < 1;

/**
 * Reads the parts and says how much of what is needed, before stock sizes, waste or price come into it
 * (material-lists-and-cutlists.md §1). Each part is classified by its catalog item: boards become cuts, sheets become pieces to
 * nest, units are counted, bulk volumes and coverage areas are summed, and "fastening" rules add fasteners. Deterministic:
 * everything is sorted by item and part id.
 */
export function computeTakeoff(
  parts: readonly ResolvedPart[],
  resolver: Pick<CatalogResolver, 'get'>,
): Takeoff {
  const warnings: Diagnostic[] = [];
  const linear = new Map<string, Array<LinearDemand['cuts'][number]>>();
  const sheets = new Map<string, SheetPiece[]>();
  const units: Bucket = new Map();
  const fasteners: Bucket = new Map();
  const bulk: Bucket = new Map();
  const coverage: Bucket = new Map();

  const sorted = [...parts].sort((a, b) => a.id.localeCompare(b.id));
  for (const p of sorted) {
    const item: CatalogItem | undefined = resolver.get(p.catalogItemId);
    if (!item) {
      warnings.push({
        severity: 'warning',
        code: 'BOM_UNKNOWN_ITEM',
        message: `Not counted: "${p.catalogItemId}" is not in the catalog`,
        entityId: p.id,
      });
      continue;
    }
    // pieces drawn only to show something (the discs of a tree) are never bought
    if (item.tags?.includes('display')) continue;
    switch (p.dims.kind) {
      case 'linear': {
        const list = linear.get(item.id) ?? [];
        list.push({
          partId: p.id,
          length: p.dims.length,
          ...(p.assemblyId ? { assemblyId: p.assemblyId } : {}),
        });
        linear.set(item.id, list);
        break;
      }
      case 'sheet': {
        const list = sheets.get(item.id) ?? [];
        // the stock's grain runs along its length; a piece whose own grain runs along x (a sheet laid sideways) is nested turned
        const sideways =
          p.dims.grainAngle !== undefined && Math.abs(Math.cos(p.dims.grainAngle)) > Math.SQRT1_2;
        list.push({
          partId: p.id,
          width: sideways ? extent(p, 'y') : extent(p, 'x'),
          height: sideways ? extent(p, 'x') : extent(p, 'y'),
          canRotate: item.sheet?.grain === 'none',
          ...(p.assemblyId ? { assemblyId: p.assemblyId } : {}),
        });
        sheets.set(item.id, list);
        break;
      }
      case 'unit':
      case 'cutUnit':
        bump(units, item.id, p.assemblyId, 1);
        break;
      case 'bulk':
        if (p.dims.volume.mode === 'explicit') bump(bulk, item.id, p.assemblyId, p.dims.volume.mm3);
        else
          warnings.push({
            severity: 'warning',
            code: 'BOM_BULK_SOLID',
            message: 'Volume of a referenced solid is not measured yet: not counted',
            entityId: p.id,
          });
        break;
      case 'coverage':
        bump(coverage, item.id, p.assemblyId, p.dims.area * (item.coverage?.coatsDefault ?? 1));
        break;
    }
    for (const rule of p.fastening?.rules ?? []) {
      if (!resolver.get(rule.catalogItemId))
        warnings.push({
          severity: 'warning',
          code: 'BOM_UNKNOWN_ITEM',
          message: `Fastener "${rule.catalogItemId}" is not in the catalog`,
          entityId: p.id,
        });
      else bump(fasteners, rule.catalogItemId, p.assemblyId, fastenerCount(p, rule));
    }
  }

  const counts = (b: Bucket): CountDemand[] =>
    [...b]
      .sort(([a], [c]) => a.localeCompare(c))
      .map(([itemId, m]) => ({ itemId, count: total(m), usage: usageOf(m) }));
  const quantities = (b: Bucket): QuantityDemand[] =>
    [...b]
      .sort(([a], [c]) => a.localeCompare(c))
      .map(([itemId, m]) => ({ itemId, quantity: total(m), usage: usageOf(m) }));

  return {
    linear: [...linear]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([itemId, cuts]) => ({
        itemId,
        cuts: [...cuts].sort((a, b) => b.length - a.length || a.partId.localeCompare(b.partId)),
      })),
    sheets: [...sheets]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([itemId, pieces]) => ({ itemId, pieces })),
    units: counts(units),
    fasteners: counts(fasteners),
    bulk: quantities(bulk),
    coverage: quantities(coverage),
    warnings,
  };
}

/** Whether a piece is a whole sheet of its item (either way round): it needs no nesting. */
export function isFullSheet(
  piece: Pick<SheetPiece, 'width' | 'height'>,
  sheet: { width: number; length: number },
): boolean {
  return (
    (near(piece.width, sheet.width) && near(piece.height, sheet.length)) ||
    (near(piece.width, sheet.length) && near(piece.height, sheet.width))
  );
}
