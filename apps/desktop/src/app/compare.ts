import { elevation, makeDrawing, renderSvg } from '@homecad/drawings';
import { buildMaterialList, diffMaterialLists, ALL_NEW_WORK, type ListDiff } from '@homecad/bom';
import {
  createVisibilityEvaluator,
  contextFromSettings,
  type ProjectDocument,
} from '@homecad/core';
import type { CatalogResolver } from '@homecad/catalog';
import type { ResolvedPart } from '@homecad/geometry';

export interface OptionComparison {
  readonly diff: ListDiff;
  /** The two options seen from the same side at the same scale, as SVG. */
  readonly svgA: string;
  readonly svgB: string;
  readonly currency: string;
}

/** What is drawn when the project shows `optionId` of `setId`. */
function partsFor(
  doc: ProjectDocument,
  parts: readonly ResolvedPart[],
  setId: string,
  optionId: string,
): ResolvedPart[] {
  const d = {
    ...doc,
    settings: {
      ...doc.settings,
      activeOptionSelection: { ...doc.settings.activeOptionSelection, [setId]: optionId },
    },
  };
  const visible = createVisibilityEvaluator(d, contextFromSettings(d, 'complete'));
  return parts.filter(
    (p) =>
      p.drawn &&
      (p.source === 'generated' && p.assemblyId
        ? visible.entity('assembly', p.assemblyId).visible
        : visible.entity('part', p.id).visible),
  );
}

/**
 * Two options of a set side by side: the material lists compared (what only one buys, what differs, the change in cost) and the
 * two shown from the south at one scale, so they can be judged against each other.
 */
export function compareOptions(
  doc: ProjectDocument,
  parts: readonly ResolvedPart[],
  resolver: CatalogResolver,
  setId: string,
  optionA: string,
  optionB: string,
  now: string,
): OptionComparison {
  const list = (opt: string) =>
    buildMaterialList(
      doc,
      parts,
      resolver,
      { ...ALL_NEW_WORK, optionSelection: { [setId]: opt } },
      { now },
    ).list;
  const a = list(optionA);
  const b = list(optionB);
  const lookup = (id: string) => resolver.get(id);
  const da = elevation(partsFor(doc, parts, setId, optionA), lookup, {
    side: 'south',
    featureEdges: false,
  });
  const db = elevation(partsFor(doc, parts, setId, optionB), lookup, {
    side: 'south',
    featureEdges: false,
  });
  // both pictures get the same frame: the union of the two, so the same size on screen means the same size in the world
  const x0 = Math.min(da.bounds.x0, db.bounds.x0);
  const y0 = Math.min(da.bounds.y0, db.bounds.y0);
  const x1 = Math.max(da.bounds.x1, db.bounds.x1);
  const y1 = Math.max(da.bounds.y1, db.bounds.y1);
  const frame = {
    id: 'frame',
    items: [
      {
        t: 'poly' as const,
        pts: [
          { x: x0, y: y0 },
          { x: x1, y: y1 },
        ],
        closed: false,
        zOrder: -1,
      },
    ],
  };
  const svg = (d: typeof da) =>
    renderSvg(makeDrawing([...d.layers, frame]), { scale: 1 / 96, margin: 300, hatches: false });
  return { diff: diffMaterialLists(a, b), svgA: svg(da), svgB: svg(db), currency: a.currency };
}
