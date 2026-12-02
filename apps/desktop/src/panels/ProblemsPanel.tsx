import { hintFor } from './problem-hints';
import type { Diagnostic, SelectionItem } from '@homecad/core';
import { useApp, useAppState } from '../app/app-context';
import { stagesOf } from '../app/completeness';
import { useDiagnostics } from './use-diagnostics';

/** The build stages in order, each ticked off or listing what is left; only for a project with outside walls. */
function Stages({ doc }: { doc: Parameters<typeof stagesOf>[0] }) {
  const stages = stagesOf(doc);
  const walls = Object.values(doc.assemblies).filter((a) => a.type === 'wall').length;
  if (walls === 0) return null;
  const left = stages.filter((s) => s.todo.length > 0).length;
  return (
    <details className="build-stages" data-testid="build-stages" open>
      <summary>
        Build stages: {stages.length - left} of {stages.length} done
      </summary>
      <ol>
        {stages.map((s) => (
          <li key={s.id} data-stage={s.id} data-done={s.todo.length === 0 ? 'yes' : 'no'}>
            <span aria-hidden="true">{s.todo.length === 0 ? '✓' : '○'}</span> {s.label}
            {s.todo.length > 0 && (
              <ul>
                {s.todo.map((m) => (
                  <li key={m.code}>{m.message}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}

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
        <Stages doc={doc} />
      </div>
    );
  return (
    <div className="panel-body" data-testid="panel-problems">
      <Stages doc={doc} />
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
                title={item ? 'Click to select what this is about' : undefined}
                onClick={() => item && app.selection.select([item], 'replace')}
              >
                <span aria-label={p.severity}>{ICON[p.severity]}</span>
                <span>
                  {p.message}
                  {hintFor(p.code) ? (
                    <small className="problem-hint">{hintFor(p.code)}</small>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
