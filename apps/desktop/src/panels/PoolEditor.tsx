import { POOL_SHAPES, poolShapePreset, type PoolShapeId } from '@homecad/assemblies';
import type { Assembly, ProjectDocument } from '@homecad/core';
import type { AppController } from '../app/app-controller';
import { readLength, showLength } from './fields';
import { TextField } from './TextField';

type Pt = { x: number; y: number };
type Shape =
  | { kind: 'rectangle'; length: number; width: number; cornerRadius: number }
  | { kind: 'freeform'; outline: Pt[] };

const boxOf = (shape: Shape): { L: number; W: number } => {
  if (shape.kind === 'rectangle') return { L: shape.length, W: shape.width };
  const xs = shape.outline.map((p) => p.x);
  const ys = shape.outline.map((p) => p.y);
  return { L: Math.max(...xs) - Math.min(...xs), W: Math.max(...ys) - Math.min(...ys) };
};

/**
 * What the Pool's parameters cannot show as a form: the shape (ready-made ones, and every corner of a free-form one), and where the
 * lights and skimmers go. Each change is one undo step.
 */
export function PoolEditor({
  assembly,
  doc,
  app,
}: {
  readonly assembly: Assembly;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const params = assembly.params as {
    shape?: Shape;
    fittings?: {
      lights?: number;
      skimmers?: number;
      lightPositions?: Pt[];
      skimmerPositions?: Pt[];
    };
  };
  const shape: Shape = params.shape ?? {
    kind: 'rectangle',
    length: 9753.6,
    width: 4876.8,
    cornerRadius: 0,
  };
  const units = doc.settings;
  const patch = (p: Record<string, unknown>): void => {
    const r = app.bus.dispatch({
      type: 'assembly.updateParams',
      payload: { id: assembly.id, patch: p },
    });
    if (!r.ok) app.notify('error', r.error.message);
  };
  const fittings = params.fittings ?? {};
  const setFittings = (more: Record<string, unknown>): void =>
    patch({ fittings: { ...fittings, ...more } });

  const points = (
    list: Pt[] | undefined,
    key: 'lightPositions' | 'skimmerPositions',
    label: string,
    count: number,
  ) => {
    const given = list ?? [];
    return (
      <div className="pool-positions" data-testid={`pool-${key}`}>
        <h5>{label}</h5>
        <p className="muted">
          {given.length === 0
            ? `Spaced evenly for you (${count}). Add a position to place them yourself.`
            : `${given.length} placed by hand; the rest are spaced evenly.`}
        </p>
        {given.map((q, i) => (
          <div className="pool-position" key={i}>
            <TextField
              label={`${label} ${i + 1} along`}
              compact
              value={showLength(q.x, units)}
              onCommit={(t) => {
                const v = readLength(t, units);
                if (!v.ok) return v.message;
                setFittings({ [key]: given.map((g, k) => (k === i ? { ...g, x: v.mm } : g)) });
                return null;
              }}
            />
            <TextField
              label={`${label} ${i + 1} across`}
              compact
              value={showLength(q.y, units)}
              onCommit={(t) => {
                const v = readLength(t, units);
                if (!v.ok) return v.message;
                setFittings({ [key]: given.map((g, k) => (k === i ? { ...g, y: v.mm } : g)) });
                return null;
              }}
            />
            <button
              type="button"
              aria-label={`Remove ${label.toLowerCase()} ${i + 1}`}
              onClick={() => setFittings({ [key]: given.filter((_, k) => k !== i) })}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          data-testid={`pool-add-${key}`}
          onClick={() => {
            const { L, W } = boxOf(shape);
            setFittings({ [key]: [...given, { x: L / 2, y: key === 'lightPositions' ? 0 : W }] });
          }}
        >
          + Place one
        </button>
      </div>
    );
  };

  return (
    <section className="pool-editor" data-testid="pool-editor" aria-label="Pool shape and fittings">
      <h4>Shape</h4>
      <div className="field">
        <label htmlFor={`pool-shape-${assembly.id}`}>Start from a shape</label>
        <select
          id={`pool-shape-${assembly.id}`}
          data-testid="pool-shape-preset"
          value=""
          onChange={(e) => {
            if (!e.target.value) return;
            const { L, W } = boxOf(shape);
            patch({ shape: poolShapePreset(e.target.value as PoolShapeId, L, W) });
          }}
        >
          <option value="">Choose a shape (keeps the length and width)…</option>
          {POOL_SHAPES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      {shape.kind === 'freeform' ? (
        <div data-testid="pool-outline">
          <p className="muted">
            {shape.outline.length} corners. Edit any of them (distances from the shallow end's south
            corner), add one, or remove one.
          </p>
          {shape.outline.map((q, i) => (
            <div className="pool-position" key={i}>
              <TextField
                label={`Corner ${i + 1} along`}
                compact
                value={showLength(q.x, units)}
                onCommit={(t) => {
                  const v = readLength(t, units);
                  if (!v.ok) return v.message;
                  patch({
                    shape: {
                      kind: 'freeform',
                      outline: shape.outline.map((g, k) => (k === i ? { ...g, x: v.mm } : g)),
                    },
                  });
                  return null;
                }}
              />
              <TextField
                label={`Corner ${i + 1} across`}
                compact
                value={showLength(q.y, units)}
                onCommit={(t) => {
                  const v = readLength(t, units);
                  if (!v.ok) return v.message;
                  patch({
                    shape: {
                      kind: 'freeform',
                      outline: shape.outline.map((g, k) => (k === i ? { ...g, y: v.mm } : g)),
                    },
                  });
                  return null;
                }}
              />
              <button
                type="button"
                aria-label={`Remove corner ${i + 1}`}
                disabled={shape.outline.length <= 3}
                onClick={() =>
                  patch({
                    shape: { kind: 'freeform', outline: shape.outline.filter((_, k) => k !== i) },
                  })
                }
              >
                ✕
              </button>
            </div>
          ))}
          <button
            type="button"
            data-testid="pool-add-corner"
            onClick={() => {
              // a new corner halfway along the longest side
              const o = shape.outline;
              let best = 0;
              let len = -1;
              o.forEach((p, i) => {
                const n = o[(i + 1) % o.length]!;
                const d = Math.hypot(n.x - p.x, n.y - p.y);
                if (d > len) {
                  len = d;
                  best = i;
                }
              });
              const a = o[best]!;
              const b = o[(best + 1) % o.length]!;
              const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
              const next = [...o.slice(0, best + 1), mid, ...o.slice(best + 1)];
              patch({ shape: { kind: 'freeform', outline: next } });
            }}
          >
            + Add a corner
          </button>
        </div>
      ) : null}
      <h4>Lights and skimmers</h4>
      {points(
        params.fittings?.lightPositions,
        'lightPositions',
        'Light',
        params.fittings?.lights ?? 2,
      )}
      {points(
        params.fittings?.skimmerPositions,
        'skimmerPositions',
        'Skimmer',
        params.fittings?.skimmers ?? 2,
      )}
    </section>
  );
}
