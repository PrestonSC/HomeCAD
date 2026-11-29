import {
  contextFromSettings,
  createVisibilityEvaluator,
  type ProjectDocument,
} from '@homecad/core';
import { useApp } from '../app/app-context';
import { useEffect } from 'react';
import type { ViewportBridge } from './ViewportPanel';

/**
 * Keeps the viewport showing the document's parts. The derivation remembers the result for every part that did not change
 * and the batch table only touches what differs, so editing one part of a large project costs one part.
 */
export function useScenePartsSync(doc: ProjectDocument, bridge: ViewportBridge): void {
  const app = useApp();
  useEffect(() => {
    const resolved = app.parts().parts;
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
    doc.catalog,
    doc.settings,
    doc.options,
    doc.optionSets,
    doc.phases,
    app,
    bridge,
  ]);
}
