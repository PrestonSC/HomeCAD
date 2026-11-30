import { arrangeViewports, autoDimensionPlan, AUTO_DIMENSION } from '@homecad/drawings';
import { useState } from 'react';
import { useApp, useAppState } from '../app/app-context';
import {
  buildingCentre,
  elevationViewFor,
  markerAt,
  markerDistance,
  markerOf,
  newSheet,
  planViewFor,
  sectionFor,
  type Side,
} from '../app/drawings';
import { appIds } from '../app/project-session';
import { DrawingDialog } from '../dialogs/DrawingDialog';
import { readLength, showLength } from './fields';
import { TextField } from './TextField';

const SIDES: readonly Side[] = ['south', 'east', 'north', 'west'];

/** Saved plans, elevations and sections, and the sheets they go on. */
export function ViewsPanel() {
  const app = useApp();
  const { doc } = useAppState();
  const [open, setOpen] = useState<{ kind: 'view' | 'sheet'; id: string } | null>(null);
  const [side, setSide] = useState<Side>('south');
  const [looking, setLooking] = useState<Side>('north');
  const [pick, setPick] = useState<Record<string, boolean>>({});

  const views = Object.values(doc.views).filter((v) =>
    ['plan', 'elevation', 'section'].includes(v.kind),
  );
  const sheets = Object.values(doc.sheets);
  const levels = Object.values(doc.levels).sort((a, b) => a.elevation - b.elevation);

  const dispatch = (c: unknown): string | null => {
    const r = app.bus.dispatch(c as never);
    return r.ok ? null : r.error.message;
  };
  const fail = (m: string | null): void => {
    if (m) app.notify('error', m);
  };

  const addPlan = (levelId: string): void =>
    fail(dispatch({ type: 'view.create', payload: { view: planViewFor(doc, levelId, appIds) } }));
  const addElevation = (): void => {
    const centre = buildingCentre(app.parts().parts);
    fail(
      dispatch({
        type: 'view.create',
        payload: { view: elevationViewFor(doc, side, centre, appIds) },
      }),
    );
  };
  const addSection = (): void => {
    const centre = buildingCentre(app.parts().parts);
    const { view, marker } = sectionFor(doc, looking, centre, appIds);
    const r = app.bus.transaction('Add section', (tx) => {
      tx.dispatch({ type: 'view.create', payload: { view } });
      tx.dispatch({ type: 'annotation.create', payload: { annotation: marker } });
    });
    if (!r.ok) app.notify('error', r.error.message);
  };
  const dimension = (levelId: string): void => {
    const old = Object.values(doc.annotations).filter(
      (a) => a.template === AUTO_DIMENSION && a.levelId === levelId,
    );
    const made = autoDimensionPlan(doc, levelId, appIds);
    if (made.length === 0)
      return app.notify('info', 'There are no walls on this level to dimension.');
    const r = app.bus.transaction('Dimension plan', (tx) => {
      for (const a of old) tx.dispatch({ type: 'annotation.delete', payload: { id: a.id } });
      for (const a of made) tx.dispatch({ type: 'annotation.create', payload: { annotation: a } });
    });
    if (!r.ok) app.notify('error', r.error.message);
  };
  const makeSheet = (): void => {
    const ids = views.filter((v) => pick[v.id]).map((v) => v.id);
    const chosen = ids.length > 0 ? ids : views.map((v) => v.id);
    if (chosen.length === 0) return app.notify('info', 'Make a view first.');
    const { parts } = app.parts();
    const sheet = newSheet(doc, [], appIds);
    const viewports = arrangeViewports(
      doc,
      parts,
      (id) => app.catalog().get(id),
      chosen,
      sheet.size,
      sheet.orientation,
    );
    fail(dispatch({ type: 'sheet.create', payload: { sheet: { ...sheet, viewports } } }));
    setPick({});
  };

  return (
    <div className="views" data-testid="panel-views">
      <h4>Views</h4>
      <div className="views-add">
        {levels.map((l) => (
          <button
            key={l.id}
            type="button"
            data-testid={`add-plan-${l.id}`}
            onClick={() => addPlan(l.id)}
          >
            + {l.name} plan
          </button>
        ))}
        <span className="views-row">
          <select
            aria-label="Elevation side"
            value={side}
            onChange={(e) => setSide(e.target.value as Side)}
          >
            {SIDES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button type="button" data-testid="add-elevation" onClick={addElevation}>
            + Elevation
          </button>
        </span>
        <span className="views-row">
          <select
            aria-label="Section looks"
            value={looking}
            onChange={(e) => setLooking(e.target.value as Side)}
          >
            {SIDES.map((s) => (
              <option key={s} value={s}>
                looking {s}
              </option>
            ))}
          </select>
          <button type="button" data-testid="add-section" onClick={addSection}>
            + Section
          </button>
        </span>
      </div>
      {views.length === 0 && (
        <p className="muted">No views yet. Add a plan, elevation or section above.</p>
      )}
      <ul className="views-list">
        {views.map((v) => {
          const marker = markerOf(doc, v.id);
          return (
            <li key={v.id} data-testid="view-row" data-kind={v.kind}>
              <label className="views-name">
                <input
                  type="checkbox"
                  aria-label={`Put ${v.name} on a sheet`}
                  checked={pick[v.id] ?? false}
                  onChange={(e) => setPick({ ...pick, [v.id]: e.target.checked })}
                />
                <strong>{v.name}</strong>
              </label>
              <span className="views-row">
                <button
                  type="button"
                  data-testid="view-open"
                  onClick={() => setOpen({ kind: 'view', id: v.id })}
                >
                  Open
                </button>
                {v.kind === 'plan' && v.levelId && (
                  <button
                    type="button"
                    data-testid="view-dimension"
                    onClick={() => dimension(v.levelId!)}
                  >
                    Dimension
                  </button>
                )}
                <button
                  type="button"
                  className="link"
                  aria-label={`Delete ${v.name}`}
                  onClick={() => fail(dispatch({ type: 'view.delete', payload: { id: v.id } }))}
                >
                  Delete
                </button>
              </span>
              {v.kind === 'section' && marker && (
                <TextField
                  label="Cut at"
                  value={showLength(markerDistance(marker), doc.settings)}
                  testId={`section-at-${v.id}`}
                  onCommit={(t) => {
                    const r = readLength(t, doc.settings);
                    if (!r.ok) return r.message;
                    return dispatch({
                      type: 'annotation.update',
                      payload: { annotation: markerAt(marker, r.mm) },
                    });
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
      <h4>Sheets</h4>
      <button type="button" data-testid="add-sheet" onClick={makeSheet}>
        + Sheet from {Object.values(pick).some(Boolean) ? 'ticked views' : 'all views'}
      </button>
      <ul className="views-list">
        {sheets.map((s) => (
          <li key={s.id} data-testid="sheet-row">
            <strong>
              {s.number} {s.name}
            </strong>
            <span className="views-row">
              <button
                type="button"
                data-testid="sheet-open"
                onClick={() => setOpen({ kind: 'sheet', id: s.id })}
              >
                Open
              </button>
              <button
                type="button"
                className="link"
                aria-label={`Delete ${s.name}`}
                onClick={() => fail(dispatch({ type: 'sheet.delete', payload: { id: s.id } }))}
              >
                Delete
              </button>
            </span>
          </li>
        ))}
      </ul>
      {open && <DrawingDialog target={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
