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
const ORDER: Record<Diagnostic['severity'], number> = { error: 0, warning: 1, info: 2 };
const NAME: Record<Diagnostic['severity'], [string, string]> = {
  error: ['error', 'errors'],
  warning: ['warning', 'warnings'],
  info: ['note', 'notes'],
};

/** What is wrong with the project. Click a problem to select the thing it is about. */
export function ProblemsPanel() {
  const app = useApp();
  const { doc } = useAppState();
  const all = useDiagnostics();
  // the ones that need doing something about come first
  const problems = [...all].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  const counts = { error: 0, warning: 0, info: 0 };
  for (const p of problems) counts[p.severity]++;
  if (problems.length === 0)
    return (
      <div className="panel-body" data-testid="panel-problems">
        <p className="muted">No problems found.</p>
      </div>
    );
  return (
    <div className="panel-body" data-testid="panel-problems">
      <div className="problem-summary" data-testid="problem-summary">
        {(['error', 'warning', 'info'] as const)
          .filter((k) => counts[k] > 0)
          .map((k) => (
            <span
              key={k}
              className="problem-chip"
              data-severity={k}
              data-testid={`problem-count-${k}`}
            >
              {ICON[k]} {counts[k]} {NAME[k][counts[k] === 1 ? 0 : 1]}
            </span>
          ))}
      </div>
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
