import type { ReactNode } from 'react';
import { useState } from 'react';
import { appIds } from '../app/project-session';
import { useApp, useAppState, useBom, useSelectionState } from '../app/app-context';
import type { ScopeChoice } from '../app/bom-controller';

const valueOf = (c: ScopeChoice): string => (c.kind === 'saved' ? `saved:${c.id}` : c.kind);

/** Chooses what a list is about and how it is grouped; saves the choice in the file when asked. Shared by both lists. */
export function ScopeBar({ children }: { readonly children?: ReactNode }) {
  const app = useApp();
  const { doc } = useAppState();
  const { bom, state } = useBom();
  const selection = useSelectionState();
  const [naming, setNaming] = useState<string | null>(null);
  const choice = bom.getChoice();
  const saved = Object.values(doc.materialScopes).sort((a, b) => a.name.localeCompare(b.name));
  const scope = state.scope;
  const nothingSelected = selection.selection.items.length === 0;

  const choose = (v: string): void => {
    if (v === 'all' || v === 'selection') bom.choose({ kind: v });
    else bom.choose({ kind: 'saved', id: v.slice('saved:'.length) });
  };

  /** Edits to grouping or the phase filter go to the file when a saved scope is open, else stay with the list. */
  const edit = (patch: Partial<Pick<typeof scope, 'groupBy' | 'phaseFilter'>>): void => {
    if (choice.kind === 'saved' && doc.materialScopes[choice.id]) {
      app.bus.dispatch({
        type: 'scope.update',
        payload: { scope: { ...doc.materialScopes[choice.id]!, ...patch } },
      });
      bom.setDraft(patch);
    } else bom.setDraft(patch);
  };

  const save = (name: string): void => {
    const trimmed = name.trim();
    if (!trimmed) return setNaming(null);
    const id = appIds();
    const r = app.bus.dispatch({
      type: 'scope.create',
      payload: { scope: { ...scope, id, name: trimmed } },
    });
    if (r.ok) bom.choose({ kind: 'saved', id });
    setNaming(null);
  };

  return (
    <div className="bom-bar" role="group" aria-label="Scope">
      <label>
        Scope
        <select
          data-testid="bom-scope"
          value={valueOf(choice)}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="all">Whole project</option>
          <option value="selection" disabled={nothingSelected && choice.kind !== 'selection'}>
            Selection
          </option>
          {saved.map((s) => (
            <option key={s.id} value={`saved:${s.id}`}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Group by
        <select
          data-testid="bom-groupby"
          value={scope.groupBy}
          onChange={(e) => edit({ groupBy: e.target.value as typeof scope.groupBy })}
        >
          <option value="category">Category</option>
          <option value="department">Department</option>
          <option value="assembly">Assembly</option>
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          data-testid="bom-existing"
          checked={scope.phaseFilter === 'all'}
          onChange={(e) => edit({ phaseFilter: e.target.checked ? 'all' : 'newOnly' })}
        />
        Include existing
      </label>
      {naming === null ? (
        <>
          <button type="button" data-testid="bom-save-scope" onClick={() => setNaming('')}>
            Save scope…
          </button>
          {choice.kind === 'saved' && (
            <button
              type="button"
              data-testid="bom-delete-scope"
              onClick={() => {
                app.bus.dispatch({ type: 'scope.delete', payload: { id: choice.id } });
                bom.choose({ kind: 'all' });
              }}
            >
              Delete scope
            </button>
          )}
        </>
      ) : (
        <form
          className="bom-name"
          onSubmit={(e) => {
            e.preventDefault();
            save(naming);
          }}
        >
          <input
            autoFocus
            aria-label="Scope name"
            data-testid="bom-scope-name"
            value={naming}
            placeholder="Name"
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setNaming(null)}
          />
          <button type="submit">Save</button>
          <button type="button" onClick={() => setNaming(null)}>
            Cancel
          </button>
        </form>
      )}
      {children ? (
        <>
          <span className="spacer" />
          {children}
        </>
      ) : null}
    </div>
  );
}
