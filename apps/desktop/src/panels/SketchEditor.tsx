import type { Annotation, ProjectDocument } from '@homecad/core';
import { formatArea } from '@homecad/units';
import type { AppController } from '../app/app-controller';
import { sketchArea, sketchEdges, type Sketch } from '../app/sketch';
import { buildAlongSketch, SKETCH_BUILDS } from '../app/sketch-build';
import { showLength } from './fields';
import { TextField } from './TextField';

/** A sketch: its name, its pieces with their lengths, and what can be built along it. */
export function SketchEditor({
  annotation,
  doc,
  app,
}: {
  readonly annotation: Annotation;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const sketch: Sketch = {
    id: annotation.id,
    label: annotation.label ?? 'Sketch',
    points: annotation.points ?? [],
    closed: Boolean(annotation.closed),
    levelId: annotation.levelId ?? null,
    hidden: Boolean(annotation.hidden),
  };
  const edges = sketchEdges(sketch);
  const units = doc.settings;
  const level = sketch.levelId ? doc.levels[sketch.levelId] : undefined;
  return (
    <div data-testid="properties-sketch">
      <h3>{sketch.label}</h3>
      <TextField
        label="Name"
        value={sketch.label}
        testId="sketch-name"
        onCommit={(t) => {
          if (t.trim() === '') return 'Give it a name';
          const r = app.bus.dispatch({
            type: 'annotation.update',
            payload: { annotation: { ...annotation, label: t.trim() } },
          });
          return r.ok ? null : r.error.message;
        }}
      />
      <label className="check">
        <input
          type="checkbox"
          data-testid="sketch-visible"
          checked={!sketch.hidden}
          onChange={(e) =>
            void app.bus.dispatch({
              type: 'annotation.update',
              payload: { annotation: { ...annotation, hidden: !e.target.checked } },
            })
          }
        />{' '}
        Show in the views
      </label>
      <dl className="facts">
        <dt>Level</dt>
        <dd>{level?.name || 'Site'}</dd>
        <dt>Shape</dt>
        <dd>{sketch.closed ? 'Closed' : 'Open line'}</dd>
        {sketch.closed ? (
          <>
            <dt>Area</dt>
            <dd>{formatArea(Math.abs(sketchArea(sketch.points)), { system: units.unitSystem })}</dd>
          </>
        ) : null}
      </dl>
      <table className="variants" data-testid="sketch-edges">
        <thead>
          <tr>
            <th>Piece</th>
            <th>Length</th>
          </tr>
        </thead>
        <tbody>
          {edges.map((e, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>{showLength(e.length, units)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h4>Build along it</h4>
      <p className="muted">
        The sketch stays where it is. Walls follow its lines; a foundation, floor or slab fills a
        closed shape.
      </p>
      <div className="sketch-builds">
        {SKETCH_BUILDS.map((b) => (
          <button
            key={b.kind}
            type="button"
            data-testid={`sketch-build-${b.kind}`}
            disabled={b.needs === 'shape' && !sketch.closed}
            title={b.needs === 'shape' && !sketch.closed ? 'Needs a closed shape' : undefined}
            onClick={() => {
              const r = buildAlongSketch(doc, annotation.id, b.kind);
              if (!r.ok) return app.notify('error', r.message);
              const res = app.bus.transaction(r.build.label, (tx) => {
                for (const c of r.build.commands) tx.dispatch(c);
              });
              if (!res.ok) return app.notify('error', res.error.message);
              if (r.build.select.length > 0) app.selection.select([...r.build.select], 'replace');
            }}
          >
            {b.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        data-testid="sketch-delete"
        onClick={() =>
          app.bus.dispatch({ type: 'annotation.delete', payload: { id: annotation.id } })
        }
      >
        Delete this sketch
      </button>
    </div>
  );
}
