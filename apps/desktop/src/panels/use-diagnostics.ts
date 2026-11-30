import { validateDocument, type Diagnostic } from '@homecad/core';
import { useMemo } from 'react';
import { excavationsOf } from '../viewport/excavation';
import { useApp, useAppState } from '../app/app-context';

/** Everything wrong with the open project: the document's own problems, then what the generators had to say. */
export function useDiagnostics(): readonly Diagnostic[] {
  const app = useApp();
  const { doc } = useAppState();
  return useMemo(() => {
    const resolver = app.catalog();
    const dug: Diagnostic[] = excavationsOf(doc, app.terrain()).map((e) => ({
      severity: 'info',
      code: 'EXCAVATION',
      message: `Dig ${(e.volume / 764_554_857.984).toFixed(1)} cu yd of earth, about ${(e.depth / 304.8).toFixed(1)} ft deep, for ${doc.assemblies[e.assemblyId]?.name ?? 'a floor'} below the ground (to haul away; not in the material list)`,
      entityId: e.assemblyId,
    }));
    return [...validateDocument(doc, (id) => resolver.get(id)), ...app.parts().diagnostics, ...dug];
  }, [app, doc]);
}
