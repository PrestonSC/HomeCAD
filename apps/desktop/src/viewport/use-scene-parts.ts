import { sketchSegments } from '../app/sketch';
import { excavationsOf } from './excavation';
import type { ProjectDocument } from '@homecad/core';
import { phasedParts } from '../app/phase-view';
import { assemblyGroupsOf, selectedIds } from '../app/selected-parts';
import { detailLayerOf } from '../app/detail-layers';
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
  const { fasteners, phaseFilter, hiddenDetail, fastenerAssemblies } = useAppState();
  const { selection } = useSelectionState();
  useEffect(() => {
    const resolved = app.parts().parts;
    // Hidden parts, parts on hidden layers, and parts outside the phase or option being viewed are not drawn; what is existing
    // is grey and what comes down is red, by the view's phase filter.
    const phased = phasedParts(doc, resolved, phaseFilter);
    const counts = phased.counts;
    // layers switched off inside an assembly ("Inside this object" in Properties) are not drawn
    const shown =
      hiddenDetail.size === 0
        ? phased.shown
        : phased.shown.filter((p) => {
            const hide = p.assemblyId ? hiddenDetail.get(p.assemblyId) : undefined;
            return (
              !hide ||
              !hide.has(detailLayerOf(doc, p.assemblyId!, p.id.slice(p.assemblyId!.length + 1)).id)
            );
          });
    bridge.setPhaseCounts(counts);
    const own =
      fastenerAssemblies.size > 0
        ? shown.filter((p) => p.assemblyId && fastenerAssemblies.has(p.assemblyId))
        : [];
    const global =
      fasteners === 'off'
        ? []
        : fastenersFor(
            shown,
            app,
            fasteners === 'all' ? null : selectedIds(selection.items, shown, assemblyGroupsOf(doc)),
          );
    const mine = own.length > 0 ? fastenersFor(own, app, null) : [];
    const seen = new Set(global.map((f) => f.id));
    bridge.setParts(
      global.length === 0 && mine.length === 0
        ? shown
        : [...shown, ...global, ...mine.filter((f) => !seen.has(f.id))],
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
    phaseFilter,
    hiddenDetail,
    fastenerAssemblies,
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

/** Keeps the viewport showing the lot, the ground and the sun. */
export function useSiteSync(doc: ProjectDocument, bridge: ViewportBridge): void {
  const app = useApp();
  useEffect(() => {
    bridge.setSketch(sketchSegments(doc));
  }, [doc, bridge]);
  const { siteView } = useAppState();
  useEffect(() => {
    bridge.setSite(
      siteDrawing(doc.site, app.terrain(), {
        contourInterval: siteView.contourInterval,
        underlay: app.underlaySegments(),
        images: app.imageUnderlays(),
        holes: excavationsOf(doc, app.terrain()).map((e) => e.outline),
        showFlatGround: app.parts().parts.some((p) => p.drawn && p.bbox.min.z < -600),
      }),
    );
    const loc = doc.site.location;
    if (siteView.sun.on && loc) {
      const when = localHourToUtcMs(siteView.sun.date, siteView.sun.hour, loc.lon);
      bridge.setSun(sunDirection(sunPosition(when, loc.lat, loc.lon), doc.site.trueNorthAngle));
    } else bridge.setSun(null);
    // the holes come from floors and levels: only those, not every edit, redraw the ground
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.site, doc.assemblies, doc.levels, app, bridge, siteView]);
}
