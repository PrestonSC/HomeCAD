import type { Diagnostic, SelectionItem } from '@homecad/core';
import { useApp, useAppState } from '../app/app-context';
import { useDiagnostics } from './use-diagnostics';

/** The selection item an entity id stands for, by looking it up in the document. */
export function itemFor(
  id: string,
  doc: { parts: object; assemblies: object; levels: object; structures: object; groups: object },
): SelectionItem | null {
  const has = (o: object): boolean => Object.prototype.hasOwnProperty.call(o, id);
  if (has(doc.parts)) return { kind: 'part', id };
  if (has(doc.assemblies)) return { kind: 'assembly', id };
  if (has(doc.levels)) return { kind: 'level', id };
  if (has(doc.structures)) return { kind: 'structure', id };
  if (has(doc.groups)) return { kind: 'group', id };
  return null;
}

const ICON: Record<Diagnostic['severity'], string> = { error: '⛔', warning: '⚠', info: 'ℹ' };

/** What is wrong with the project. Click a problem to select the thing it is about. */
export function ProblemsPanel() {
  const app = useApp();
  const { doc } = useAppState();
  const problems = useDiagnostics();
  if (problems.length === 0)
    return (
      <div className="panel-body" data-testid="panel-problems">
        <p className="muted">No problems found.</p>
      </div>
    );
  return (
    <div className="panel-body" data-testid="panel-problems">
      <ul className="problem-list" aria-label="Problems">
        {problems.map((p, i) => {
          const item = p.entityId ? itemFor(p.entityId, doc) : null;
          return (
            <li key={`${p.code}:${p.entityId ?? ''}:${i}`}>
              <button
                type="button"
                className="problem"
                data-severity={p.severity}
                data-code={p.code}
                disabled={!item}
                onClick={() => item && app.selection.select([item], 'replace')}
              >
                <span aria-label={p.severity}>{ICON[p.severity]}</span>
                <span>{p.message}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
