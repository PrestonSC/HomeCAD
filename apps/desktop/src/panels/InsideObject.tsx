import type { Assembly, ProjectDocument } from '@homecad/core';
import type { AppController } from '../app/app-controller';
import { useAppState } from '../app/app-context';
import { detailLayersFor } from '../app/detail-layers';

/**
 * "Inside this object": the layers of the selected assembly (a wall's framing, sheathing, insulation, drywall, tape and joint compound…)
 * each with a switch, so you can strip a wall back to its studs, or look at just the drywall. A view setting: nothing in the project
 * changes, and it is not saved. Screws and nails can be drawn for this object whatever the global setting is.
 */
export function InsideObject({
  assembly,
  doc,
  app,
}: {
  readonly assembly: Assembly;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const { hiddenDetail, fastenerAssemblies } = useAppState();
  // only what is drawn: coverage that is just counted (tape, compound by the area) has nothing to show
  const ids = app
    .parts()
    .parts.flatMap((p) => (p.drawn && p.id.startsWith(`${assembly.id}#`) ? [p.id] : []));
  const layers = detailLayersFor(doc, assembly.id, ids, (id) => app.catalog().get(id)?.name);
  const hidden = hiddenDetail.get(assembly.id) ?? new Set<string>();
  if (layers.length < 2) return null;
  const params = assembly.params as { layers?: Array<{ kind?: string }>; drywallFinish?: unknown };
  const hasDrywall =
    assembly.type === 'wall' && (params.layers ?? []).some((l) => l.kind === 'drywall');
  const finished = params.drywallFinish !== null && params.drywallFinish !== undefined;
  const all = layers.map((l) => l.id);
  return (
    <details className="inside-object" open data-testid="inside-object">
      <summary>Inside this object</summary>
      <ul className="inside-layers">
        {layers.map((l) => {
          const shown = !hidden.has(l.id);
          return (
            <li key={l.id} data-shown={shown}>
              <label>
                <input
                  type="checkbox"
                  checked={shown}
                  data-testid={`inside-layer-${l.id}`}
                  onChange={(e) => app.setDetailHidden(assembly.id, l.id, !e.target.checked)}
                />{' '}
                {l.label} <span className="muted">({l.count})</span>
              </label>{' '}
              <button
                type="button"
                className="link"
                data-testid={`inside-only-${l.id}`}
                title="Show only this layer"
                onClick={() => app.isolateDetail(assembly.id, all, [l.id])}
              >
                only
              </button>
            </li>
          );
        })}
      </ul>
      <div className="inside-actions">
        <button
          type="button"
          data-testid="inside-show-all"
          disabled={hidden.size === 0}
          onClick={() => app.showAllDetail(assembly.id)}
        >
          Show all layers
        </button>
        {hasDrywall && (
          <label title="Paper tape over every seam, joint compound over the tape, and a spot over each screw. Also counted on the material list.">
            <input
              type="checkbox"
              checked={finished}
              data-testid="inside-finish"
              onChange={(e) => {
                const r = app.bus.dispatch({
                  type: 'assembly.updateParams',
                  payload: {
                    id: assembly.id,
                    patch: {
                      drywallFinish: e.target.checked
                        ? {
                            tape: 'drywall.tape.paper-250',
                            compound: 'drywall.compound.all-purpose',
                            cornerBead: 'drywall.cornerbead.metal-8ft',
                            outsideCorners: 0,
                          }
                        : null,
                    },
                  },
                });
                if (!r.ok) app.notify('error', r.error.message);
              }}
            />{' '}
            Tape and joint compound
          </label>
        )}
        <label>
          <input
            type="checkbox"
            checked={fastenerAssemblies.has(assembly.id)}
            data-testid="inside-fasteners"
            onChange={(e) => app.setAssemblyFasteners(assembly.id, e.target.checked)}
          />{' '}
          Draw screws and nails
        </label>
      </div>
    </details>
  );
}
