import type { CatalogResolver } from '@homecad/catalog';
import type { CatalogItem, Diagnostic, MaterialScope, ProjectDocument } from '@homecad/core';
import type { ResolvedPart } from '@homecad/geometry';
import { optimizeCuts, type CutPlan, type StockOption } from './cut-optimizer';
import { assemblyShortNames, partLabels } from './labels';
import { nestSheets, type PieceRequest, type SheetOption, type SheetPlan } from './sheet-nesting';
import { selectParts } from './scope';
import { computeTakeoff, type CountDemand, type QuantityDemand, type Usage } from './takeoff';

/** A line of the shopping list. The same shape is what is published to the cloud (cloud-sync-and-mobile.md). */
export interface MaterialLine {
  /** Stable: `${catalogItemId}|${variantId}`. The merge key when the list is published again. */
  readonly lineKey: string;
  readonly catalogItemId: string;
  readonly variantId: string;
  readonly name: string;
  readonly variantLabel: string;
  readonly category: string;
  readonly department?: string;
  /** What to buy, after packing and waste: a whole number of `purchaseUnit`s. */
  readonly quantity: number;
  readonly purchaseUnit: string;
  /** Before waste, in the same unit (a fraction of a pallet for loose bricks). */
  readonly netQuantity: number;
  /** The waste allowance applied, as a fraction. */
  readonly waste: number;
  readonly unitPrice?: number;
  readonly extPrice?: number;
  readonly usage: readonly {
    readonly assemblyId?: string;
    readonly assemblyName?: string;
    readonly count: number;
  }[];
  /** Ids of the parts this line is for, so a click can select them. */
  readonly partIds: readonly string[];
  readonly notes?: string;
}

export interface MaterialList {
  readonly scopeId: string;
  readonly generatedAt: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly currency: string;
  readonly lines: readonly MaterialLine[];
  /** Price per group (by the scope's `groupBy`), lines without a price left out. */
  readonly subtotals: Readonly<Record<string, number>>;
  /** Sum of the priced lines, before tax. */
  readonly total: number;
  readonly tax?: number;
  readonly totalWithTax?: number;
  /** Lines that could not be priced. */
  readonly unpricedLines: number;
  readonly warnings: readonly Diagnostic[];
}

export interface DemolitionLine {
  readonly catalogItemId: string;
  readonly name: string;
  readonly count: number;
}

export interface CutListEntry {
  readonly catalogItemId: string;
  readonly name: string;
  readonly plan: CutPlan;
}
export interface SheetListEntry {
  readonly catalogItemId: string;
  readonly name: string;
  readonly plan: SheetPlan;
}

export interface BuiltList {
  readonly list: MaterialList;
  readonly cuts: readonly CutListEntry[];
  readonly sheets: readonly SheetListEntry[];
  /** Existing things the scope removes: informational, not bought. */
  readonly demolition: readonly DemolitionLine[];
}

export interface BuildOptions {
  /** ISO time stamped on the list (the domain has no clock). */
  readonly now: string;
  /** Waste fraction per line key or catalog item id; wins over everything else. */
  readonly wasteOverrides?: Readonly<Record<string, number>>;
  /** Variant to use for an item, by item id (the "pin"). */
  readonly pinnedVariants?: Readonly<Record<string, string>>;
}

type Variant = CatalogItem['variants'][number];

const EPS = 1e-9;
const ceil = (n: number): number => Math.ceil(n - EPS);

/** The waste fraction for a line: an override, then the item's own, then the project's default for its category. */
export function wasteFor(
  doc: ProjectDocument,
  item: CatalogItem,
  lineKey: string,
  overrides: BuildOptions['wasteOverrides'],
): number {
  const o = overrides?.[lineKey] ?? overrides?.[item.id];
  if (o !== undefined) return Math.max(0, o);
  return Math.max(0, item.wasteFactor ?? doc.settings.wasteFactors[item.category] ?? 0);
}

/**
 * Turns the parts into a shopping list (material-lists-and-cutlists.md §1): chooses the parts that need buying, measures them,
 * plans the cuts and the sheets, picks the stock sizes and packs, adds waste, and prices it. Pure and deterministic.
 */
export function buildMaterialList(
  doc: ProjectDocument,
  allParts: readonly ResolvedPart[],
  resolver: CatalogResolver,
  scope: MaterialScope,
  options: BuildOptions,
): BuiltList {
  const { purchase, demolition } = selectParts(doc, allParts, scope);
  const take = computeTakeoff(purchase, resolver);
  const labels = partLabels(doc, purchase);
  const shorts = assemblyShortNames(doc);
  const warnings: Diagnostic[] = [...take.warnings];
  const lines: MaterialLine[] = [];
  const cuts: CutListEntry[] = [];
  const sheets: SheetListEntry[] = [];
  const kerf = scope.optimizer.kerf;
  const partsOf = new Map<string, string[]>(); // item id → part ids

  for (const p of purchase) {
    const list = partsOf.get(p.catalogItemId) ?? [];
    list.push(p.id);
    partsOf.set(p.catalogItemId, list);
  }

  const asmName = (id: string | undefined): string | undefined =>
    id === undefined
      ? undefined
      : doc.assemblies[id]?.name || shorts.get(id) || doc.assemblies[id]?.type;
  const withNames = (u: readonly Usage[]): MaterialLine['usage'] =>
    u.map(
      (x) =>
        ({
          ...(x.assemblyId !== undefined
            ? { assemblyId: x.assemblyId, assemblyName: asmName(x.assemblyId) }
            : {}),
          count: x.count,
        }) as MaterialLine['usage'][number],
    );

  const choose = (item: CatalogItem, usable: (v: Variant) => boolean): Variant[] => {
    const pin = options.pinnedVariants?.[item.id];
    const prefer = scope.optimizer.preferVariants?.[item.id] ?? [];
    let vs = item.variants.filter(usable);
    if (pin && vs.some((v) => v.id === pin)) vs = vs.filter((v) => v.id === pin);
    else if (prefer.length > 0 && vs.some((v) => prefer.includes(v.id)))
      vs = vs.filter((v) => prefer.includes(v.id));
    return vs;
  };
  const priceOf = (
    item: CatalogItem,
    v: Variant,
  ): { amount: number; currency: string } | undefined => resolver.price(item.id, v.id);

  const addLine = (
    item: CatalogItem,
    v: Variant,
    net: number,
    quantity: number,
    waste: number,
    usage: readonly Usage[],
    partIds: readonly string[],
  ): void => {
    const price = priceOf(item, v);
    const lineKey = `${item.id}|${v.id}`;
    lines.push({
      lineKey,
      catalogItemId: item.id,
      variantId: v.id,
      name: item.name,
      variantLabel: v.label,
      category: item.category,
      ...(item.store?.department ? { department: item.store.department } : {}),
      quantity,
      purchaseUnit: v.purchaseUnit,
      netQuantity: net,
      waste,
      ...(price ? { unitPrice: price.amount, extPrice: round2(price.amount * quantity) } : {}),
      usage: withNames(usage),
      partIds: [...partIds].sort(),
    });
  };

  // ── boards: plan the cuts, then buy the pieces ──
  for (const demand of take.linear) {
    const item = resolver.get(demand.itemId)!;
    const vs = choose(item, (v) => v.length !== undefined);
    if (vs.length === 0) {
      warnings.push({
        severity: 'warning',
        code: 'BOM_NO_STOCK_LENGTHS',
        message: `${item.name}: no stock length is known, so the cuts cannot be planned`,
        entityId: item.id,
      });
      continue;
    }
    const stock: StockOption[] = vs.map((v) => ({
      variantId: v.id,
      length: v.length!,
      ...(priceOf(item, v) ? { price: priceOf(item, v)!.amount } : {}),
    }));
    const requests = demand.cuts.map((c) => ({
      id: c.partId,
      length: c.length,
      label: labels.get(c.partId) ?? c.partId,
    }));
    const plan = scope.optimizer.allowMixedLengths
      ? optimizeCuts(requests, stock, { kerf, minOffcut: scope.optimizer.minOffcut })
      : singleLength(requests, stock, kerf, scope.optimizer.minOffcut);
    warnings.push(...plan.warnings);
    cuts.push({ catalogItemId: item.id, name: item.name, plan });
    const byVariant = new Map<string, (typeof plan.stock)[number][]>();
    for (const s of plan.stock)
      byVariant.set(s.variantId, [...(byVariant.get(s.variantId) ?? []), s]);
    const asmOfCut = new Map(demand.cuts.map((c) => [c.partId, c.assemblyId] as const));
    for (const [variantId, pieces] of [...byVariant].sort(([a], [b]) => a.localeCompare(b))) {
      const v = item.variants.find((x) => x.id === variantId)!;
      const waste = wasteFor(doc, item, `${item.id}|${v.id}`, options.wasteOverrides);
      const usage = tally(pieces.flatMap((s) => s.cuts.map((c) => asmOfCut.get(c.id))));
      addLine(
        item,
        v,
        pieces.length,
        pieces.length +
          extraPieces(
            pieces.reduce((t, st) => t + st.cuts.reduce((x, c) => x + c.length, 0), 0),
            pieces.reduce((t, st) => t + st.length, 0),
            pieces.length,
            waste,
          ),
        waste,
        usage,
        pieces.flatMap((s) => s.cuts.map((c) => c.id)),
      );
    }
  }

  // ── sheets: nest the pieces ──
  for (const demand of take.sheets) {
    const item = resolver.get(demand.itemId)!;
    const base = item.sheet;
    const vs = choose(item, (v) => v.sheetSize !== undefined || base !== undefined);
    const options2: SheetOption[] = vs.flatMap((v) => {
      const size = v.sheetSize ?? (base ? { width: base.width, length: base.length } : undefined);
      return size
        ? [
            {
              variantId: v.id,
              width: size.width,
              length: size.length,
              ...(priceOf(item, v) ? { price: priceOf(item, v)!.amount } : {}),
            },
          ]
        : [];
    });
    const pieces: PieceRequest[] = demand.pieces.map((p) => ({
      id: p.partId,
      width: p.width,
      height: p.height,
      canRotate: p.canRotate,
      label: labels.get(p.partId) ?? p.partId,
    }));
    const plan = nestSheets(pieces, options2, { kerf });
    warnings.push(...plan.warnings);
    sheets.push({ catalogItemId: item.id, name: item.name, plan });
    const asmOfPiece = new Map(demand.pieces.map((p) => [p.partId, p.assemblyId] as const));
    const byVariant = new Map<string, (typeof plan.sheets)[number][]>();
    for (const s of plan.sheets)
      byVariant.set(s.variantId, [...(byVariant.get(s.variantId) ?? []), s]);
    for (const [variantId, planned] of [...byVariant].sort(([a], [b]) => a.localeCompare(b))) {
      const v = item.variants.find((x) => x.id === variantId)!;
      const waste = wasteFor(doc, item, `${item.id}|${v.id}`, options.wasteOverrides);
      const usage = tally(planned.flatMap((s) => s.placements.map((p) => asmOfPiece.get(p.id))));
      addLine(
        item,
        v,
        planned.length,
        planned.length +
          extraPieces(
            planned.reduce(
              (t, sh) => t + sh.placements.reduce((x, p) => x + p.width * p.height, 0),
              0,
            ),
            planned.reduce((t, sh) => t + sh.width * sh.length, 0),
            planned.length,
            waste,
          ),
        waste,
        usage,
        planned.flatMap((s) => s.placements.map((p) => p.id)),
      );
    }
  }

  // ── things counted: units, cut pieces and fasteners together ──
  const counts = new Map<string, { net: number; usage: Usage[] }>();
  for (const d of [...take.units, ...take.fasteners] as CountDemand[]) {
    const c = counts.get(d.itemId) ?? { net: 0, usage: [] };
    c.net += d.count;
    c.usage.push(...d.usage);
    counts.set(d.itemId, c);
  }
  for (const [itemId, c] of [...counts].sort(([a], [b]) => a.localeCompare(b))) {
    const item = resolver.get(itemId)!;
    purchaseByPack(item, Math.ceil(c.net - EPS), mergeUsage(c.usage));
  }

  // ── things measured: bulk volumes and coverage ──
  for (const d of take.bulk) purchaseMeasured(resolver.get(d.itemId)!, d, 'volume');
  for (const d of take.coverage) purchaseMeasured(resolver.get(d.itemId)!, d, 'area');

  function purchaseByPack(item: CatalogItem, net: number, usage: readonly Usage[]): void {
    const vs = choose(item, () => true);
    const w0 = wasteFor(doc, item, `${item.id}|`, options.wasteOverrides);
    const v = cheapestPack(item, vs, ceil(net * (1 + w0)), (x) => x.yield?.count ?? 1);
    const per = v.yield?.count ?? 1;
    // the waste allowance may be set for this very line
    const waste = wasteFor(doc, item, `${item.id}|${v.id}`, options.wasteOverrides);
    addLine(
      item,
      v,
      net / per,
      ceil(ceil(net * (1 + waste)) / per),
      waste,
      usage,
      partsOf.get(item.id) ?? [],
    );
  }

  function purchaseMeasured(item: CatalogItem, d: QuantityDemand, field: 'volume' | 'area'): void {
    // coverage sold by length (starter strip, ridge cap) is asked for as a length in mm written as an area of that many mm²
    const perOf = (v: Variant): number =>
      v.yield?.[field] ?? (field === 'area' ? (v.yield?.length ?? 0) : 0);
    const vs = choose(item, (v) => perOf(v) > 0);
    if (vs.length === 0) {
      warnings.push({
        severity: 'warning',
        code: 'BOM_NO_YIELD',
        message: `${item.name}: no variant says how much ${field} one unit covers, so it cannot be turned into a purchase`,
        entityId: item.id,
      });
      return;
    }
    const w0 = wasteFor(doc, item, `${item.id}|`, options.wasteOverrides);
    const v = cheapestPack(item, vs, d.quantity * (1 + w0), perOf);
    const per = perOf(v);
    const waste = wasteFor(doc, item, `${item.id}|${v.id}`, options.wasteOverrides);
    addLine(
      item,
      v,
      d.quantity / per,
      ceil((d.quantity * (1 + waste)) / per),
      waste,
      d.usage,
      partsOf.get(item.id) ?? [],
    );
  }

  /** The variant that covers `need` for the least money (or the least over-buying when something has no price). */
  function cheapestPack(
    item: CatalogItem,
    vs: readonly Variant[],
    need: number,
    per: (v: Variant) => number,
  ): Variant {
    const allPriced = vs.every((v) => priceOf(item, v) !== undefined);
    let best: { v: Variant; cost: number; over: number } | undefined;
    for (const v of vs) {
      const units = ceil(need / per(v));
      const cost = allPriced ? units * priceOf(item, v)!.amount : units * per(v);
      const over = units * per(v) - need;
      if (
        !best ||
        cost < best.cost - 1e-9 ||
        (Math.abs(cost - best.cost) <= 1e-9 && over < best.over - 1e-9)
      )
        best = { v, cost, over };
    }
    return best!.v;
  }

  lines.sort(
    (a, b) =>
      a.category.localeCompare(b.category) ||
      a.name.localeCompare(b.name) ||
      a.variantLabel.localeCompare(b.variantLabel) ||
      a.lineKey.localeCompare(b.lineKey),
  );

  // ── prices ──
  const priced = lines.filter((l) => l.extPrice !== undefined);
  const total = round2(priced.reduce((s, l) => s + l.extPrice!, 0));
  const subtotals: Record<string, number> = {};
  for (const l of priced) {
    for (const [group, share] of groupsOf(l, scope.groupBy))
      subtotals[group] = round2((subtotals[group] ?? 0) + l.extPrice! * share);
  }
  const unpriced = lines.length - priced.length;
  if (unpriced > 0)
    warnings.push({
      severity: 'info',
      code: 'BOM_UNPRICED',
      message: `${unpriced} line${unpriced === 1 ? ' has' : 's have'} no price and ${unpriced === 1 ? 'is' : 'are'} not in the total`,
    });
  const taxRate = doc.settings.taxRate;
  const currency = resolverCurrency(lines, resolver, doc);

  const list: MaterialList = {
    scopeId: scope.id,
    generatedAt: options.now,
    projectId: doc.id,
    projectName: doc.name,
    currency,
    lines,
    subtotals,
    total,
    ...(taxRate
      ? { tax: round2(total * taxRate), totalWithTax: round2(total * (1 + taxRate)) }
      : {}),
    unpricedLines: unpriced,
    warnings,
  };

  const names = new Map<string, { name: string; count: number }>();
  for (const p of demolition) {
    const n = names.get(p.catalogItemId) ?? {
      name: resolver.get(p.catalogItemId)?.name ?? p.catalogItemId,
      count: 0,
    };
    n.count++;
    names.set(p.catalogItemId, n);
  }
  return {
    list,
    cuts: cuts.sort((a, b) => a.catalogItemId.localeCompare(b.catalogItemId)),
    sheets: sheets.sort((a, b) => a.catalogItemId.localeCompare(b.catalogItemId)),
    demolition: [...names]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([catalogItemId, v]) => ({ catalogItemId, name: v.name, count: v.count })),
  };
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * How many more pieces to buy to cover waste (damage, bad boards, mistakes). The allowance is a share of what is *used*;
 * the unused ends of stock and gaps on sheets already cover it, so extra pieces are bought only for what they do not.
 * `used` and `capacity` share a unit (mm of board, mm² of sheet); `count` is the number of pieces planned.
 */
export function extraPieces(used: number, capacity: number, count: number, waste: number): number {
  if (count === 0 || waste <= 0) return 0;
  const allowance = used * waste;
  const slack = capacity - used;
  return slack >= allowance - EPS ? 0 : ceil((allowance - slack) / (capacity / count));
}

function tally(ids: ReadonlyArray<string | undefined>): Usage[] {
  const m = new Map<string | undefined, number>();
  for (const id of ids) m.set(id, (m.get(id) ?? 0) + 1);
  return mergeUsage(
    [...m].map(([assemblyId, count]) => ({
      ...(assemblyId !== undefined ? { assemblyId } : {}),
      count,
    })),
  );
}

function mergeUsage(usage: readonly Usage[]): Usage[] {
  const m = new Map<string | undefined, number>();
  for (const u of usage) m.set(u.assemblyId, (m.get(u.assemblyId) ?? 0) + u.count);
  return [...m]
    .map(([assemblyId, count]) => ({ ...(assemblyId !== undefined ? { assemblyId } : {}), count }))
    .sort((a, b) => (a.assemblyId ?? '').localeCompare(b.assemblyId ?? ''));
}

/** With "use mixed lengths" off: the single stock length that makes the cheapest plan. */
function singleLength(
  requests: Parameters<typeof optimizeCuts>[0],
  stock: readonly StockOption[],
  kerf: number,
  minOffcut: number,
): CutPlan {
  let best: CutPlan | undefined;
  for (const s of stock) {
    const plan = optimizeCuts(requests, [s], { kerf, minOffcut });
    const better =
      !best ||
      plan.unplaceable.length < best.unplaceable.length ||
      (plan.unplaceable.length === best.unplaceable.length &&
        (plan.cost ?? plan.stockLength) < (best.cost ?? best.stockLength));
    if (better) best = plan;
  }
  return best ?? optimizeCuts(requests, [], { kerf, minOffcut });
}

/** Which subtotal groups a line belongs to, and what share of its price goes to each. */
function groupsOf(l: MaterialLine, by: MaterialScope['groupBy']): Array<[string, number]> {
  if (by === 'department') return [[l.department ?? 'Other', 1]];
  if (by === 'assembly') {
    const total = l.usage.reduce((s, u) => s + u.count, 0);
    if (total === 0) return [['Not in an assembly', 1]];
    return l.usage.map((u): [string, number] => [
      u.assemblyName ?? 'Not in an assembly',
      u.count / total,
    ]);
  }
  return [[l.category, 1]];
}

function resolverCurrency(
  lines: readonly MaterialLine[],
  resolver: CatalogResolver,
  doc: ProjectDocument,
): string {
  for (const l of lines) {
    const p = resolver.price(l.catalogItemId, l.variantId);
    if (p) return p.currency;
  }
  return doc.catalog.priceOverrides?.[0]?.price.currency ?? 'USD';
}
