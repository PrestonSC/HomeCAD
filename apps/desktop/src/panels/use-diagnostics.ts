import { validateDocument, type Diagnostic } from '@homecad/core';
import { useMemo } from 'react';
import { useApp, useAppState } from '../app/app-context';

/** Everything wrong with the open project: the document's own problems, then what the generators had to say. */
export function useDiagnostics(): readonly Diagnostic[] {
  const app = useApp();
  const { doc } = useAppState();
  return useMemo(() => {
    const resolver = app.catalog();
    return [...validateDocument(doc, (id) => resolver.get(id)), ...app.parts().diagnostics];
  }, [app, doc]);
}
