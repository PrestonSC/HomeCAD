import {
  contextFromSettings,
  createVisibilityEvaluator,
  type ProjectDocument,
} from '@homecad/core';
import { fastenerInstances, type ResolvedPart } from '@homecad/geometry';
import { localHourToUtcMs, sunDirection, sunPosition } from '@homecad/site';
import { siteDrawing } from './site-drawing';
import { useApp, useAppState, useSelectionState } from '../app/app-context';
import { useEffect } from 'react';
import type { ViewportBridge } from './ViewportPanel';

/**
 * Keeps the viewport showing the document's parts. The derivation remembers the result for every part that did not change
 * and the batch table only touches what differs, so editing one part of a large project costs one part.
 */
export function useScenePartsSync(doc: ProjectDocument, bridge: ViewportBridge): void {
  const app = useApp();
  const { fasteners } = useAppState();
  const { selection } = useSelectionState();
  useEffect(() => {
    const resolved = app.parts().parts;
    // Hidden parts, parts on hidden layers and parts outside the current phase or option are not drawn.
    const visible = createVisibilityEvaluator(doc, contextFromSettings(doc));
    const shown = resolved.filter(
      (p) =>
        p.drawn &&
        (p.source === 'generated' && p.assemblyId
          ? visible.entity('assembly', p.assemblyId).visible
          : visible.entity('part', p.id).visible),
    );
    bridge.setParts(
      fasteners === 'off'
        ? shown
        : [
            ...shown,
            ...fastenersFor(
              shown,
              app,
              fasteners === 'all' ? null : selectedIds(selection.items, shown),
            ),
          ],
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    doc.parts,
    doc.layers,
    doc.assemblies,
    doc.levels,
    doc.catalog,
    doc.settings,
    doc.options,
    doc.optionSets,
    doc.phases,
    app,
    bridge,
    fasteners,
    selection,
  ]);
}

/** Most fasteners drawn at once, so "all" stays smooth on a big project. */
const MAX_FASTENERS = 20_000;

function fastenersFor(
  parts: readonly ResolvedPart[],
  app: ReturnType<typeof useApp>,
  only: ReadonlySet<string> | null,
): ResolvedPart[] {
  const lookup = (id: string) => app.catalog().get(id);
  const out: ResolvedPart[] = [];
  for (const p of parts) {
    if (only && !only.has(p.id)) continue;
    out.push(...fastenerInstances(p, lookup));
    if (out.length >= MAX_FASTENERS) break;
  }
  return out;
}

/** The ids of the parts that are selected, directly or through an assembly or group. */
function selectedIds(
  items: readonly { kind: string; id?: string; assemblyId?: string; roleKey?: string }[],
  parts: readonly ResolvedPart[],
): Set<string> {
  const ids = new Set<string>();
  const assemblies = new Set<string>();
  const groups = new Set<string>();
  for (const i of items) {
    if (i.kind === 'part' && i.id) ids.add(i.id);
    else if (i.kind === 'assembly' && i.id) assemblies.add(i.id);
    else if (i.kind === 'group' && i.id) groups.add(i.id);
    else if (i.kind === 'generatedPart' && i.assemblyId) ids.add(`${i.assemblyId}#${i.roleKey}`);
  }
  for (const p of parts)
    if ((p.assemblyId && assemblies.has(p.assemblyId)) || (p.groupId && groups.has(p.groupId)))
      ids.add(p.id);
  return ids;
}

/** Keeps the viewport showing the lot, the ground and the sun. */
export function useSiteSync(doc: ProjectDocument, bridge: ViewportBridge): void {
  const app = useApp();
  const { siteView } = useAppState();
  useEffect(() => {
    bridge.setSite(
      siteDrawing(doc.site, app.terrain(), { contourInterval: siteView.contourInterval }),
    );
    const loc = doc.site.location;
    if (siteView.sun.on && loc) {
      const when = localHourToUtcMs(siteView.sun.date, siteView.sun.hour, loc.lon);
      bridge.setSun(sunDirection(sunPosition(when, loc.lat, loc.lon), doc.site.trueNorthAngle));
    } else bridge.setSun(null);
  }, [doc.site, app, bridge, siteView]);
}
