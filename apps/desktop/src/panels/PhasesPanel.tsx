import { useState } from 'react';
import type { PhaseFilter, SelectionItem } from '@homecad/core';
import { useApp, useAppState, useSelectionState } from '../app/app-context';
import { appIds } from '../app/project-session';
import { TextField } from './TextField';

export const FILTER_LABELS: Readonly<Record<PhaseFilter, string>> = {
  complete: 'Complete',
  existingDemo: 'Existing + demolition',
  newOnly: 'New only',
  allPhases: 'All phases',
};

type Target =
  | { kind: 'assembly' | 'part' | 'group' | 'structure'; id: string }
  | { kind: 'generatedPart'; assemblyId: string; roleKey: string };

/** The selected things that can be demolished. */
export function demolishTargets(items: readonly SelectionItem[]): Target[] {
  const out: Target[] = [];
  for (const i of items) {
    if (i.kind === 'generatedPart')
      out.push({ kind: 'generatedPart', assemblyId: i.assemblyId, roleKey: i.roleKey });
    else if (
      i.kind === 'assembly' ||
      i.kind === 'part' ||
      i.kind === 'group' ||
      i.kind === 'structure'
    )
      out.push({ kind: i.kind, id: i.id });
  }
  return out;
}

/** The phases of the project: which one you are working in, which ones the viewport shows, and tearing things down. */
export function PhasesPanel() {
  const app = useApp();
  const { doc, phaseFilter, editExisting } = useAppState();
  const { selection } = useSelectionState();
  const phases = [...doc.phases].sort((a, b) => a.order - b.order);
  const targets = demolishTargets(selection.items);
  // a project with one phase has nothing to choose: the section stays folded until there is more than one
  const [open, setOpen] = useState(doc.phases.length > 1);

  const send = (c: unknown, label?: string): string | null => {
    const r = app.bus.dispatch(c as never);
    if (r.ok) return null;
    if (label) app.notify('error', r.error.message);
    return r.error.message;
  };
  const addPhase = (): void => {
    const n = phases.length;
    send(
      {
        type: 'phase.create',
        payload: { phase: { id: appIds(), name: `Phase ${n}`, kind: 'new', order: n } },
      },
      'x',
    );
  };
  const demolish = (): void => {
    const r = app.bus.transaction('Demolish', (tx) => {
      for (const target of targets)
        tx.dispatch({
          type: 'entity.demolish',
          payload: { target, phaseId: doc.settings.currentPhaseId },
        });
    });
    if (!r.ok) app.notify('error', r.error.message);
  };
  const restore = (): void => {
    const r = app.bus.transaction('Restore', (tx) => {
      for (const target of targets) tx.dispatch({ type: 'entity.restore', payload: { target } });
    });
    if (!r.ok) app.notify('error', r.error.message);
  };

  return (
    <details
      className="phases"
      data-testid="panel-phases"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Phases</summary>
      <label className="field">
        <span>Working in</span>
        <select
          data-testid="phase-select"
          value={doc.settings.currentPhaseId}
          onChange={(e) =>
            send(
              { type: 'settings.update', payload: { patch: { currentPhaseId: e.target.value } } },
              'x',
            )
          }
        >
          {phases.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Show</span>
        <select
          data-testid="phase-filter"
          value={phaseFilter}
          onChange={(e) => app.setPhaseFilter(e.target.value as PhaseFilter)}
        >
          {(Object.keys(FILTER_LABELS) as PhaseFilter[]).map((f) => (
            <option key={f} value={f}>
              {FILTER_LABELS[f]}
            </option>
          ))}
        </select>
      </label>
      <label className="field-check">
        <input
          type="checkbox"
          data-testid="edit-existing"
          checked={editExisting}
          onChange={(e) => app.setEditExisting(e.target.checked)}
        />
        Edit existing construction
      </label>
      <ul className="phase-list">
        {phases.map((p, i) => (
          <li key={p.id} data-testid="phase-row">
            <TextField
              label="Phase name"
              compact
              value={p.name}
              testId={`phase-name-${i}`}
              onCommit={(t) =>
                send({
                  type: 'phase.update',
                  payload: { id: p.id, patch: { name: t.trim() || p.name } },
                })
              }
            />
            <input
              type="color"
              aria-label={`Colour of ${p.name}`}
              value={p.color ?? '#808080'}
              onChange={(e) =>
                send({
                  type: 'phase.update',
                  payload: { id: p.id, patch: { color: e.target.value } },
                })
              }
            />
            {p.kind === 'new' && (
              <span className="views-row">
                <button
                  type="button"
                  aria-label={`Move ${p.name} earlier`}
                  disabled={i <= 1}
                  onClick={() =>
                    send({ type: 'phase.move', payload: { id: p.id, to: i - 1 } }, 'x')
                  }
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move ${p.name} later`}
                  disabled={i >= phases.length - 1}
                  onClick={() =>
                    send({ type: 'phase.move', payload: { id: p.id, to: i + 1 } }, 'x')
                  }
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="link"
                  aria-label={`Delete ${p.name}`}
                  disabled={phases.filter((q) => q.kind === 'new').length <= 1}
                  onClick={() => send({ type: 'phase.delete', payload: { id: p.id } }, 'x')}
                >
                  ✕
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <div className="views-row">
        <button type="button" data-testid="phase-add" onClick={addPhase}>
          + Phase
        </button>
        <button
          type="button"
          data-testid="demolish"
          disabled={targets.length === 0}
          onClick={demolish}
        >
          Demolish selection
        </button>
        <button
          type="button"
          data-testid="restore"
          disabled={targets.length === 0}
          onClick={restore}
        >
          Restore
        </button>
      </div>
    </details>
  );
}
