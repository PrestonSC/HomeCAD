import { resolverForProject } from '@homecad/catalog';
import { validateDocument, type Diagnostic } from '@homecad/core';
import { useMemo } from 'react';
import { useAppState } from '../app/app-context';

/** Everything wrong with the open project, recomputed only when the document changes. */
export function useDiagnostics(): readonly Diagnostic[] {
  const { doc } = useAppState();
  return useMemo(() => {
    const resolver = resolverForProject(doc);
    return validateDocument(doc, (id) => resolver.get(id));
  }, [doc]);
}
