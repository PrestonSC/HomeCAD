import { resolverForProject } from '@homecad/catalog';
import {
  contextFromSettings,
  createVisibilityEvaluator,
  type ProjectDocument,
} from '@homecad/core';
import { AssemblyEngine, createDefaultRegistry } from '@homecad/assemblies';
import { useEffect, useMemo } from 'react';
import type { ViewportBridge } from './ViewportPanel';

/**
 * Keeps the viewport showing the document's parts. The derivation remembers the result for every part that did not change
 * and the batch table only touches what differs, so editing one part of a large project costs one part.
 */
export function useScenePartsSync(doc: ProjectDocument, bridge: ViewportBridge): void {
  const engine = useMemo(() => new AssemblyEngine(createDefaultRegistry()), []);
  const resolver = useMemo(
    () => resolverForProject(doc),
    // the lookup only depends on the project's catalog sections, not on every edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc.catalog, doc.settings.catalogIds],
  );
  useEffect(() => {
    const resolved = engine.resolve(doc, resolver).parts;
    // Hidden parts, parts on hidden layers and parts outside the current phase or option are not drawn.
    const visible = createVisibilityEvaluator(doc, contextFromSettings(doc));
    bridge.setParts(
      resolved.filter(
        (p) =>
          p.drawn &&
          (p.source === 'generated' && p.assemblyId
            ? visible.entity('assembly', p.assemblyId).visible
            : visible.entity('part', p.id).visible),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    doc.parts,
    doc.layers,
    doc.assemblies,
    doc.levels,
    doc.settings,
    doc.options,
    doc.optionSets,
    doc.phases,
    resolver,
    engine,
    bridge,
  ]);
}
