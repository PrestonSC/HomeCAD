import type { SelectionItem } from '@homecad/core';
import { useState } from 'react';
import { useApp, useAppState, useSelectionState } from '../app/app-context';
import { appIds } from '../app/project-session';
import { CompareDialog } from '../dialogs/CompareDialog';

/** The selected things that can belong to an option. */
function assignable(
  items: readonly SelectionItem[],
): Array<{ kind: 'assembly' | 'part' | 'group' | 'structure'; id: string }> {
  return items.flatMap((i) =>
    i.kind === 'assembly' || i.kind === 'part' || i.kind === 'group' || i.kind === 'structure'
      ? [{ kind: i.kind, id: i.id }]
      : [],
  );
}

/** Design options: sets of alternatives, which one is showing, working inside one, comparing two, and choosing one for good. */
export function OptionsPanel() {
  const app = useApp();
  const { doc, editOption } = useAppState();
  const { selection } = useSelectionState();
  const [compare, setCompare] = useState<{ setId: string; a: string; b: string } | null>(null);
  const sets = Object.values(doc.optionSets);
  const chosen = assignable(selection.items);

  const send = (c: unknown): void => {
    const r = app.bus.dispatch(c as never);
    if (!r.ok) app.notify('error', r.error.message);
  };
  const addSet = (): void => {
    const setId = appIds();
    const [a, b] = [appIds(), appIds()];
    send({
      type: 'option.createSet',
      payload: {
        set: {
          id: setId,
          name: `Option set ${sets.length + 1}`,
          optionIds: [a, b],
          primaryOptionId: a,
        },
        options: [
          { id: a, setId, name: 'Option A' },
          { id: b, setId, name: 'Option B' },
        ],
      },
    });
  };
  const assign = (optionId: string | null): void => {
    const r = app.bus.transaction('Assign to design option', (tx) => {
      for (const target of chosen)
        tx.dispatch({ type: 'option.assign', payload: { target, optionId } });
    });
    if (!r.ok) app.notify('error', r.error.message);
  };

  return (
    <details className="options" data-testid="panel-options" open={sets.length > 0}>
      <summary>Design options</summary>
      {sets.length === 0 && (
        <p className="muted">No alternatives yet. Make a set to try two designs side by side.</p>
      )}
      {sets.map((set) => {
        const showing = doc.settings.activeOptionSelection[set.id] ?? set.primaryOptionId;
        const other = set.optionIds.find((o) => o !== showing) ?? set.optionIds[0]!;
        return (
          <section key={set.id} data-testid="option-set" data-set={set.id}>
            <strong>{set.name}</strong>
            <label className="field">
              <span>Showing</span>
              <select
                data-testid="option-switch"
                value={showing}
                onChange={(e) =>
                  send({
                    type: 'option.select',
                    payload: { setId: set.id, optionId: e.target.value },
                  })
                }
              >
                {set.optionIds.map((id) => (
                  <option key={id} value={id}>
                    {doc.options[id]?.name ?? id}
                    {id === set.primaryOptionId ? ' (primary)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-check">
              <input
                type="checkbox"
                data-testid="edit-in-option"
                checked={editOption?.setId === set.id && editOption.optionId === showing}
                onChange={(e) =>
                  app.setEditOption(e.target.checked ? { setId: set.id, optionId: showing } : null)
                }
              />
              New work goes in “{doc.options[showing]?.name}”
            </label>
            <div className="views-row">
              <button
                type="button"
                data-testid="option-assign"
                disabled={chosen.length === 0}
                onClick={() => assign(showing)}
              >
                Put selection in it
              </button>
              <button type="button" disabled={chosen.length === 0} onClick={() => assign(null)}>
                In every option
              </button>
            </div>
            <div className="views-row">
              <button
                type="button"
                data-testid="option-compare"
                onClick={() => setCompare({ setId: set.id, a: showing, b: other })}
              >
                Compare
              </button>
              <button
                type="button"
                data-testid="option-accept"
                onClick={() => {
                  if (
                    window.confirm(
                      `Choose “${doc.options[showing]?.name}” for good? The other options are deleted (you can undo).`,
                    )
                  ) {
                    app.setEditOption(null);
                    send({ type: 'option.accept', payload: { setId: set.id, optionId: showing } });
                  }
                }}
              >
                Accept this option
              </button>
            </div>
          </section>
        );
      })}
      <button type="button" data-testid="option-add-set" onClick={addSet}>
        + Option set
      </button>
      {compare && (
        <CompareDialog
          setId={compare.setId}
          optionA={compare.a}
          optionB={compare.b}
          onClose={() => setCompare(null)}
        />
      )}
    </details>
  );
}
