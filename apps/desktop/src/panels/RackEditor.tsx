import { RACK_FRAMES, RACK_U, unitsOf, type RackFrameId } from '@homecad/assemblies';
import type { Assembly, ProjectDocument } from '@homecad/core';
import { useState } from 'react';
import type { AppController } from '../app/app-controller';

type Mounted = { item: string; slot: number };

/** An equipment rack: its frame, and the gear in it by rack unit, with a map of what fills each unit. */
export function RackEditor({
  assembly,
  app,
}: {
  readonly assembly: Assembly;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const p = assembly.params as {
    frame?: RackFrameId;
    items?: Mounted[];
    door?: boolean;
    sides?: boolean;
  };
  const frame = p.frame ?? 'network.rack.42u';
  const spec = RACK_FRAMES[frame];
  const items = p.items ?? [];
  const catalog = app.catalog();
  const gear = catalog.search('', { tag: 'rackmount' }, 200);
  const [choice, setChoice] = useState<string>(gear[0]?.id ?? '');
  const patch = (more: Record<string, unknown>): void => {
    const r = app.bus.dispatch({
      type: 'assembly.updateParams',
      payload: { id: assembly.id, patch: more },
    });
    if (!r.ok) app.notify('error', r.error.message);
  };
  const heightOf = (id: string): number => unitsOf(catalog.get(id)?.unit?.size.z ?? RACK_U);
  // the lowest unit where this much gear fits
  const nextFree = (units: number): number => {
    const used = new Set<number>();
    for (const m of items) for (let u = 0; u < heightOf(m.item); u++) used.add(m.slot + u);
    for (let s = 1; s + units - 1 <= spec.u; s++) {
      let ok = true;
      for (let u = 0; u < units; u++) if (used.has(s + u)) ok = false;
      if (ok) return s;
    }
    return Math.min(spec.u, items.length + 1);
  };
  const owner = new Map<number, number>();
  items.forEach((m, i) => {
    for (let u = 0; u < heightOf(m.item); u++) owner.set(m.slot + u, i);
  });
  return (
    <section className="rack-editor" data-testid="rack-editor">
      <h4>Equipment rack</h4>
      <label className="field">
        <span>Rack</span>
        <select
          value={frame}
          data-testid="rack-frame"
          onChange={(e) => patch({ frame: e.target.value })}
        >
          {(Object.keys(RACK_FRAMES) as RackFrameId[]).map((k) => (
            <option key={k} value={k}>
              {RACK_FRAMES[k].label}
            </option>
          ))}
        </select>
      </label>
      {spec.style === 'cabinet' && (
        <>
          <label className="field">
            <span>Glass door</span>
            <input
              type="checkbox"
              checked={p.door ?? false}
              data-testid="rack-door"
              onChange={(e) => patch({ door: e.target.checked })}
            />
          </label>
          <label className="field">
            <span>Side panels</span>
            <input
              type="checkbox"
              checked={p.sides ?? true}
              onChange={(e) => patch({ sides: e.target.checked })}
            />
          </label>
        </>
      )}
      <div className="field">
        <span>Add gear</span>
        <select value={choice} data-testid="rack-gear" onChange={(e) => setChoice(e.target.value)}>
          {gear.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          data-testid="rack-add"
          disabled={!choice}
          onClick={() =>
            patch({ items: [...items, { item: choice, slot: nextFree(heightOf(choice)) }] })
          }
        >
          Add to the lowest free unit
        </button>
      </div>
      <ol className="rack-list" data-testid="rack-list">
        {items.map((m, i) => (
          <li key={`${m.item}-${i}`}>
            <span>{catalog.get(m.item)?.name ?? m.item}</span>
            <label>
              unit{' '}
              <input
                type="number"
                min={1}
                max={spec.u}
                value={m.slot}
                aria-label={`Unit of ${catalog.get(m.item)?.name ?? m.item}`}
                onChange={(e) =>
                  patch({
                    items: items.map((x, j) =>
                      j === i
                        ? { ...x, slot: Math.max(1, Math.round(Number(e.target.value) || 1)) }
                        : x,
                    ),
                  })
                }
              />
            </label>
            <button
              type="button"
              aria-label={`Remove ${catalog.get(m.item)?.name ?? m.item}`}
              onClick={() => patch({ items: items.filter((_, j) => j !== i) })}
            >
              Remove
            </button>
          </li>
        ))}
      </ol>
      <div className="rack-map" data-testid="rack-map" aria-label="Rack units, top to bottom">
        {Array.from({ length: spec.u }, (_, k) => spec.u - k).map((u) => (
          <div key={u} data-unit={u} data-used={owner.has(u) ? 'yes' : 'no'}>
            {u}
          </div>
        ))}
      </div>
    </section>
  );
}
