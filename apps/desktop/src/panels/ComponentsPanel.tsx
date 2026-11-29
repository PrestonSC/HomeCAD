import { useState } from 'react';
import { useApp, useAppState, useSelectionState } from '../app/app-context';
import type { ToolManager } from '../tools/tool-manager';

/** Reusable components: save a selection once, insert it again and again, edit the master and every copy follows. */
export function ComponentsPanel({ tools }: { readonly tools: ToolManager }) {
  const app = useApp();
  const { doc } = useAppState();
  const { selection } = useSelectionState();
  const [name, setName] = useState('');
  const definitions = Object.values(doc.groups)
    .filter((g) => g.meta?.['component'] === 'definition')
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '', undefined, { numeric: true }));
  const instances = (id: string): number =>
    Object.values(doc.groups).filter(
      (g) => g.componentId === id && g.meta?.['component'] !== 'definition',
    ).length;
  const editing = (id: string): boolean =>
    (doc.groups[id]?.memberIds ?? []).some((m) => doc.parts[m]?.hidden !== true);
  const selectedParts = selection.items.filter((i) => i.kind === 'part').length;

  return (
    <section className="components" data-testid="components" aria-label="Components">
      <h4>Components</h4>
      <form
        className="layer-add"
        onSubmit={(e) => {
          e.preventDefault();
          app.makeComponent(name);
          setName('');
        }}
      >
        <input
          aria-label="Component name"
          placeholder={selectedParts > 0 ? 'Name for the selection' : 'Select parts first'}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />
        <button
          type="submit"
          disabled={name.trim() === '' || selectedParts === 0}
          data-testid="make-component"
        >
          Save
        </button>
      </form>
      {definitions.length === 0 ? (
        <p className="muted">None yet. Select parts, name them and save.</p>
      ) : null}
      <ul className="component-list">
        {definitions.map((d) => (
          <li key={d.id} data-testid={`component-${d.name}`}>
            <span className="component-name">
              {d.name} <span className="muted">×{instances(d.id)}</span>
            </span>
            {editing(d.id) ? (
              <button
                type="button"
                className="primary"
                onClick={() => app.finishEditingComponent(d.id)}
              >
                Done
              </button>
            ) : (
              <>
                <button type="button" onClick={() => tools.activate('component', d.id)}>
                  Insert
                </button>
                <button type="button" onClick={() => app.editComponent(d.id)}>
                  Edit
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Delete component ${d.name}`}
                  disabled={instances(d.id) > 0}
                  title={instances(d.id) > 0 ? 'Ungroup or delete its instances first' : 'Delete'}
                  onClick={() => app.deleteComponent(d.id)}
                >
                  ✕
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
