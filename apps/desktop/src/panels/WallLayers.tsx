import { WALL_PRESETS } from '@homecad/assemblies';
import { resolverForProject } from '@homecad/catalog';
import type { Assembly, CatalogItem, ProjectDocument } from '@homecad/core';
import { useMemo } from 'react';
import { useAppState } from '../app/app-context';
import type { AppController } from '../app/app-controller';
import { readLength, showLength } from './fields';
import { TextField } from './TextField';

type Layer = {
  kind: 'sheathing' | 'drywall' | 'insulation' | 'wrb' | 'siding' | 'finish';
  item: string;
  side: 'exterior' | 'interior';
  orientation: 'vertical' | 'horizontal';
  stagger?: boolean;
  color?: string;
  exposure?: number;
  facing?: 'none' | 'kraft' | 'foil';
};

const KINDS: ReadonlyArray<{ kind: Layer['kind']; label: string }> = [
  { kind: 'sheathing', label: 'Sheathing (OSB, plywood)' },
  { kind: 'drywall', label: 'Drywall' },
  { kind: 'insulation', label: 'Insulation (batts)' },
  { kind: 'wrb', label: 'House wrap' },
  { kind: 'siding', label: 'Siding' },
  { kind: 'finish', label: 'Wall covering (carpet, acoustic panels)' },
];

/** " · $15.80 (4'x8')" for the sheet price in the list, so thicknesses and grades can be compared where they are picked. */
export function priceNote(item: CatalogItem): string {
  const v = item.variants.find((x) => x.default) ?? item.variants[0];
  const a = v?.price?.amount;
  return a !== undefined && (item.kind === 'sheet' || item.kind === 'coverage')
    ? ` · $${a.toFixed(2)}${v?.label ? ` (${v.label})` : ''}`
    : '';
}

/** The catalog items that make sense for a kind of layer. */
export function layerChoices(kind: Layer['kind'], items: readonly CatalogItem[]): CatalogItem[] {
  const pick = (i: CatalogItem): boolean => {
    switch (kind) {
      case 'sheathing':
        // wall sheathing: OSB, plywood and the like sold for it, not cabinet panels or finish veneers
        return (
          i.category === 'sheet' &&
          i.kind === 'sheet' &&
          Boolean(i.tags?.some((t) => t === 'sheathing' || t === 'subfloor'))
        );
      case 'drywall':
        return i.category === 'drywall' && i.kind === 'sheet';
      case 'insulation':
        return i.category === 'insulation';
      case 'wrb':
        return i.category === 'siding' && /housewrap/.test(i.id) && i.kind === 'coverage';
      case 'finish':
        return i.id.startsWith('wallcovering.') && i.kind === 'coverage';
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
 * What is on each face of a wall, layer by layer. The outside face lists its layers from the outermost in (siding, house wrap,
 * sheathing); the inside face from the studs out (batts, drywall). Add, remove, reorder or change any of them (an inside wall has no
 * sheathing; a garage wall may have drywall on one side), or start from a type of wall.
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
  const { hiddenDetail } = useAppState();
  const hiddenHere = hiddenDetail.get(assembly.id) ?? new Set<string>();
  /** Hides or shows a layer in the view (its tape, compound and screws with it). It stays in the wall and in the material list. */
  const setShown = (i: number, shown: boolean): void => {
    for (const id of [`layer:${i}`, `tape:${i}`, `mud:${i}`])
      app.setDetailHidden(assembly.id, id, !shown);
  };
  const items = useMemo(() => resolverForProject(doc).items(), [doc]);
  const units = doc.settings;
  const set = (next: readonly Layer[]): void => {
    app.bus.dispatch({
      type: 'assembly.updateParams',
      payload: { id: assembly.id, patch: { layers: next } },
    });
  };
  const change = (i: number, patch: Partial<Layer>): void =>
    set(layers.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  /** Swaps a layer with the next one on the same face in the given direction. */
  const move = (i: number, d: -1 | 1): void => {
    const side = layers[i]!.side;
    let j = i + d;
    while (j >= 0 && j < layers.length && layers[j]!.side !== side) j += d;
    if (j < 0 || j >= layers.length) return;
    const next = [...layers];
    [next[i], next[j]] = [next[j]!, next[i]!];
    set(next);
  };
  const add = (side: Layer['side']): void => {
    const kind: Layer['kind'] = side === 'exterior' ? 'sheathing' : 'drywall';
    set([
      ...layers,
      {
        kind,
        item:
          layerChoices(kind, items)[0]?.id ??
          (kind === 'drywall' ? 'drywall.regular.1_2' : 'sheet.osb.7_16'),
        side,
        orientation: 'vertical',
      },
    ]);
  };

  const row = (l: Layer, i: number, sideLayers: number[]): React.ReactNode => {
    const choices = layerChoices(l.kind, items);
    const first = sideLayers[0] === i;
    const last = sideLayers.at(-1) === i;
    const chosen = items.find((c) => c.id === l.item);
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
        </div>
        <div className="layer-row">
          <select
            aria-label="Material"
            value={l.item}
            data-testid={`wall-layer-item-${i}`}
            onChange={(e) => change(i, { item: e.target.value })}
          >
            {!choices.some((c) => c.id === l.item) ? (
              <option value={l.item}>{chosen?.name ?? l.item}</option>
            ) : null}
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {priceNote(c)}
              </option>
            ))}
          </select>
        </div>
        <div className="layer-row">
          {l.kind === 'sheathing' || l.kind === 'drywall' ? (
            <select
              aria-label="Sheet direction"
              value={l.orientation}
              onChange={(e) => change(i, { orientation: e.target.value as Layer['orientation'] })}
            >
              <option value="vertical">Sheets upright</option>
              <option value="horizontal">Sheets sideways</option>
            </select>
          ) : (
            <label className="layer-color">
              Colour{' '}
              <input
                type="color"
                aria-label="Layer colour"
                value={
                  /^#[0-9a-f]{6}$/i.test(l.color ?? '')
                    ? l.color!
                    : (chosen?.appearance?.color ?? '#cccccc')
                }
                data-testid={`wall-layer-color-${i}`}
                onChange={(e) => change(i, { color: e.target.value })}
              />
            </label>
          )}
          {l.kind === 'sheathing' || l.kind === 'drywall' ? (
            <label title="Offset the joints from one row of sheets to the next, so they do not line up">
              <input
                type="checkbox"
                aria-label="Stagger the joints"
                data-testid={`wall-layer-stagger-${i}`}
                checked={l.stagger ?? l.orientation === 'horizontal'}
                onChange={(e) => change(i, { stagger: e.target.checked })}
              />{' '}
              Stagger joints
            </label>
          ) : null}
          {l.kind === 'insulation' && /r(\d+)/.exec(l.item) ? (
            <span className="muted" data-testid={`wall-layer-rvalue-${i}`}>
              R-{/r(\d+)/.exec(l.item)![1]}
            </span>
          ) : null}
          {l.kind === 'insulation' ? (
            <select
              aria-label="Insulation facing"
              data-testid={`wall-layer-facing-${i}`}
              value={l.facing ?? (/^insulation\.batt\./.test(l.item) ? 'kraft' : 'none')}
              title="The paper or foil on the room side of a batt, with its R-value printed on it"
              onChange={(e) =>
                change(i, { facing: e.target.value as NonNullable<Layer['facing']> })
              }
            >
              <option value="kraft">Kraft paper facing</option>
              <option value="foil">Foil facing</option>
              <option value="none">Unfaced</option>
            </select>
          ) : null}
          {l.kind === 'siding' ? (
            <TextField
              label="Shows"
              compact
              value={showLength(l.exposure ?? 177.8, units)}
              testId={`wall-layer-exposure-${i}`}
              onCommit={(t) => {
                const v = readLength(t, units);
                if (!v.ok) return v.message;
                change(i, { exposure: v.mm });
                return null;
              }}
            />
          ) : null}
        </div>
        <div className="layer-row layer-actions">
          <button
            type="button"
            aria-label={l.side === 'exterior' ? 'Move toward the outside' : 'Move toward the studs'}
            onClick={() => move(i, -1)}
            disabled={first}
          >
            ↑
          </button>
          <button
            type="button"
            aria-label={l.side === 'exterior' ? 'Move toward the studs' : 'Move toward the room'}
            onClick={() => move(i, 1)}
            disabled={last}
          >
            ↓
          </button>
          <button
            type="button"
            aria-label={hiddenHere.has(`layer:${i}`) ? 'Show layer' : 'Hide layer'}
            aria-pressed={hiddenHere.has(`layer:${i}`)}
            title="Hide it in the view without taking it out of the wall or the material list"
            data-testid={`wall-layer-hide-${i}`}
            onClick={() => setShown(i, hiddenHere.has(`layer:${i}`))}
          >
            {hiddenHere.has(`layer:${i}`) ? 'Show' : 'Hide'}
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
  };

  const faces: Array<{ side: Layer['side']; title: string; hint: string }> = [
    { side: 'exterior', title: 'Outside face', hint: 'outermost first' },
    { side: 'interior', title: 'Inside face', hint: 'from the studs out' },
  ];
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
      {layers.some((l) => l.kind === 'sheathing') ? (
        <label title="ZIP System tape over every seam of the outside sheathing, drawn on the seams and counted on the material list">
          <input
            type="checkbox"
            data-testid="wall-sheathing-tape"
            checked={Boolean((assembly.params as { sheathingTape?: string | null }).sheathingTape)}
            onChange={(e) =>
              app.bus.dispatch({
                type: 'assembly.updateParams',
                payload: {
                  id: assembly.id,
                  patch: { sheathingTape: e.target.checked ? 'sheathing.zip-tape.3_75x90' : null },
                },
              })
            }
          />{' '}
          Tape the sheathing seams (ZIP tape)
        </label>
      ) : null}
      {layers.length === 0 ? <p className="muted">Bare framing: nothing on either face.</p> : null}
      {faces.map((f) => {
        const idx = layers.flatMap((l, i) => (l.side === f.side ? [i] : []));
        return (
          <div key={f.side} className="wall-face" data-testid={`wall-face-${f.side}`}>
            <h5>
              {f.title} <span className="muted">· {f.hint}</span>
            </h5>
            {idx.length === 0 ? <p className="muted">Nothing on this face.</p> : null}
            <ol className="layer-list">{idx.map((i) => row(layers[i]!, i, idx))}</ol>
            <button
              type="button"
              data-testid={`wall-layer-add-${f.side}`}
              onClick={() => add(f.side)}
            >
              + Add a layer to the {f.side === 'exterior' ? 'outside' : 'inside'}
            </button>
          </div>
        );
      })}
    </section>
  );
}
