import { useState } from 'react';
import { useApp, useAppState } from '../app/app-context';
import { appIds } from '../app/project-session';

/** Layers: show, hide and lock groups of things. Every change is a command, so it is undoable. */
export function LayersPanel() {
  const app = useApp();
  const { doc } = useAppState();
  const [name, setName] = useState('');
  const layers = Object.values(doc.layers).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );

  const counts = new Map<string, number>();
  for (const section of [doc.assemblies, doc.parts])
    for (const e of Object.values(section)) {
      const id = (e as { layerId?: string }).layerId;
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }

  const update = (id: string, patch: { visible?: boolean; locked?: boolean }): void => {
    app.bus.dispatch({ type: 'layer.update', payload: { id, patch } });
  };
  const add = (): void => {
    const trimmed = name.trim();
    if (!trimmed) return;
    app.bus.dispatch({
      type: 'layer.create',
      payload: { layer: { id: appIds(), name: trimmed, visible: true } },
    });
    setName('');
  };

  return (
    <div className="panel-body" data-testid="panel-layers">
      {layers.length === 0 ? (
        <p className="muted">No layers yet. Things without a layer are always shown.</p>
      ) : null}
      <ul className="layer-list">
        {layers.map((l) => (
          <li key={l.id} className="layer-row" data-testid={`layer-${l.name}`}>
            <label title="Visible">
              <input
                type="checkbox"
                checked={l.visible !== false}
                aria-label={`Show ${l.name}`}
                onChange={(e) => update(l.id, { visible: e.target.checked })}
              />
            </label>
            <label title="Locked">
              <input
                type="checkbox"
                checked={l.locked === true}
                aria-label={`Lock ${l.name}`}
                onChange={(e) => update(l.id, { locked: e.target.checked })}
              />
              <span aria-hidden="true">🔒</span>
            </label>
            <span className="layer-name">{l.name}</span>
            <span className="muted">{counts.get(l.id) ?? 0}</span>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Delete layer ${l.name}`}
              onClick={() => app.bus.dispatch({ type: 'layer.delete', payload: { id: l.id } })}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form
        className="layer-add"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          aria-label="New layer name"
          placeholder="New layer"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" disabled={name.trim() === ''}>
          Add
        </button>
      </form>
    </div>
  );
}
