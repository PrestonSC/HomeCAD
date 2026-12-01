import { WALL_PRESETS } from '@homecad/assemblies';
import { resolverForProject } from '@homecad/catalog';
import type { Assembly, CatalogItem, ProjectDocument } from '@homecad/core';
import { useMemo } from 'react';
import type { AppController } from '../app/app-controller';

type Layer = {
  kind: 'sheathing' | 'drywall' | 'insulation' | 'wrb' | 'siding';
  item: string;
  side: 'exterior' | 'interior';
  orientation: 'vertical' | 'horizontal';
  stagger: boolean;
};

const KINDS: ReadonlyArray<{ kind: Layer['kind']; label: string }> = [
  { kind: 'sheathing', label: 'Sheathing (OSB, plywood)' },
  { kind: 'drywall', label: 'Drywall' },
  { kind: 'insulation', label: 'Insulation' },
  { kind: 'wrb', label: 'House wrap' },
  { kind: 'siding', label: 'Siding' },
];

/** The catalog items that make sense for a kind of layer. */
export function layerChoices(kind: Layer['kind'], items: readonly CatalogItem[]): CatalogItem[] {
  const pick = (i: CatalogItem): boolean => {
    switch (kind) {
      case 'sheathing':
        return i.category === 'sheet' && i.kind === 'sheet';
      case 'drywall':
        return i.category === 'drywall' && i.kind === 'sheet';
      case 'insulation':
        return i.category === 'insulation';
      case 'wrb':
        return i.category === 'siding' && /housewrap/.test(i.id) && i.kind === 'coverage';
      case 'siding':
        return (
          i.category === 'siding' &&
          i.kind === 'coverage' &&
          !/housewrap|flashing|soffit/.test(i.id)
        );
    }
  };
  return items.filter(pick).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * What is on each face of a wall, layer by layer: add, remove, reorder or change any of them (an inside wall has no sheathing; a garage
 * wall may have drywall on one side only), or start from a preset. Layers are listed from the framing outward on each face.
 */
export function WallLayers({
  assembly,
  doc,
  app,
}: {
  readonly assembly: Assembly;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const layers = ((assembly.params as { layers?: Layer[] }).layers ?? []) as Layer[];
  const items = useMemo(() => resolverForProject(doc).items(), [doc]);
  const set = (next: readonly Layer[]): void => {
    app.bus.dispatch({
      type: 'assembly.updateParams',
      payload: { id: assembly.id, patch: { layers: next } },
    });
  };
  const change = (i: number, patch: Partial<Layer>): void =>
    set(layers.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const move = (i: number, d: -1 | 1): void => {
    const j = i + d;
    if (j < 0 || j >= layers.length) return;
    const next = [...layers];
    [next[i], next[j]] = [next[j]!, next[i]!];
    set(next);
  };
  const add = (): void => {
    const first = layerChoices('drywall', items)[0];
    set([
      ...layers,
      {
        kind: 'drywall',
        item: first?.id ?? 'drywall.regular.1_2',
        side: 'interior',
        orientation: 'vertical',
        stagger: false,
      },
    ]);
  };
  return (
    <section className="wall-layers" data-testid="wall-layers" aria-label="Wall layers">
      <h4>Layers</h4>
      <div className="field">
        <label htmlFor={`wl-preset-${assembly.id}`}>Start from</label>
        <select
          id={`wl-preset-${assembly.id}`}
          data-testid="wall-layers-preset"
          value=""
          onChange={(e) => {
            const p = WALL_PRESETS.find((x) => x.id === e.target.value);
            if (p) set(p.layers as unknown as Layer[]);
          }}
        >
          <option value="">Choose a type of wall…</option>
          {WALL_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      {layers.length === 0 ? <p className="muted">Bare framing: nothing on either face.</p> : null}
      <ol className="layer-list">
        {layers.map((l, i) => {
          const choices = layerChoices(l.kind, items);
          return (
            <li key={i} data-testid={`wall-layer-${i}`}>
              <div className="layer-row">
                <select
                  aria-label="Layer kind"
                  value={l.kind}
                  data-testid={`wall-layer-kind-${i}`}
                  onChange={(e) => {
                    const kind = e.target.value as Layer['kind'];
                    change(i, { kind, item: layerChoices(kind, items)[0]?.id ?? l.item });
                  }}
                >
                  {KINDS.map((k) => (
                    <option key={k.kind} value={k.kind}>
                      {k.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Face"
                  value={l.side}
                  data-testid={`wall-layer-side-${i}`}
                  onChange={(e) => change(i, { side: e.target.value as Layer['side'] })}
                >
                  <option value="exterior">Outside face (−y)</option>
                  <option value="interior">Inside face (+y)</option>
                </select>
              </div>
              <div className="layer-row">
                <select
                  aria-label="Material"
                  value={l.item}
                  data-testid={`wall-layer-item-${i}`}
                  onChange={(e) => change(i, { item: e.target.value })}
                >
                  {!choices.some((c) => c.id === l.item) ? (
                    <option value={l.item}>
                      {items.find((c) => c.id === l.item)?.name ?? l.item}
                    </option>
                  ) : null}
                  {choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="layer-row">
                {l.kind === 'sheathing' || l.kind === 'drywall' ? (
                  <select
                    aria-label="Sheet direction"
                    value={l.orientation}
                    onChange={(e) =>
                      change(i, { orientation: e.target.value as Layer['orientation'] })
                    }
                  >
                    <option value="vertical">Sheets upright</option>
                    <option value="horizontal">Sheets sideways</option>
                  </select>
                ) : null}
                <button
                  type="button"
                  aria-label="Move layer toward the framing"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label="Move layer outward"
                  onClick={() => move(i, 1)}
                  disabled={i === layers.length - 1}
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label="Remove layer"
                  data-testid={`wall-layer-remove-${i}`}
                  onClick={() => set(layers.filter((_, k) => k !== i))}
                >
                  Remove
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <button type="button" data-testid="wall-layer-add" onClick={add}>
        + Add a layer
      </button>
    </section>
  );
}
