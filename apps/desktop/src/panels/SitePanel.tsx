import {
  formatBearing,
  parseCall,
  parseSurveyCsv,
  sunPosition,
  traverse,
  localHourToUtcMs,
  buildableArea,
} from '@homecad/site';
import type { SurveyCall } from '@homecad/core';
import { polygonArea } from '@homecad/geometry';
import { useMemo, useState } from 'react';
import { useApp, useAppState } from '../app/app-context';
import type { ToolManager } from '../tools/tool-manager';
import { readLength, showLength } from './fields';
import { TextField } from './TextField';

const FT = 304.8;
const INTERVALS: ReadonlyArray<{ label: string; mm: number | null }> = [
  { label: 'Off', mm: null },
  { label: '250 mm', mm: 250 },
  { label: '500 mm', mm: 500 },
  { label: '1 m', mm: 1000 },
  { label: '2 m', mm: 2000 },
];
const ratioText = (r: number): string =>
  Number.isFinite(r) ? `1:${Math.round(r).toLocaleString('en-US')}` : 'exact';

/** The lot: survey calls, setbacks, terrain, where it is, and the sun. */
export function SitePanel({ tools }: { readonly tools: ToolManager }) {
  const app = useApp();
  const { doc, siteView } = useAppState();
  const site = doc.site;
  const units = doc.settings;
  const dispatch = (payload: Record<string, unknown>): string | null => {
    const r = app.bus.dispatch({ type: 'site.update', payload } as never);
    return r.ok ? null : r.error.message;
  };

  return (
    <div className="panel-body site-panel" data-testid="panel-site">
      <Boundary dispatch={dispatch} />
      {site.boundary && <Setbacks dispatch={dispatch} />}
      <Terrain dispatch={dispatch} tools={tools} />
      <Location dispatch={dispatch} />
      <Underlays tools={tools} />
      <details data-testid="ifc-import">
        <summary>Import IFC (walls and slabs)</summary>
        <label className="field">
          <span>Walls and slabs from a model, drawn as massing</span>
          <input
            type="file"
            accept=".ifc"
            data-testid="ifc-file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void f.arrayBuffer().then((b) => app.importIfc(f.name, new Uint8Array(b)));
            }}
          />
        </label>
      </details>
      <details open>
        <summary>View</summary>
        <div className="field">
          <label htmlFor="site-contours">Contours</label>
          <select
            id="site-contours"
            data-testid="site-contours"
            value={siteView.contourInterval ?? ''}
            onChange={(e) =>
              app.setSiteView({
                contourInterval: e.target.value === '' ? null : Number(e.target.value),
              })
            }
          >
            {INTERVALS.map((i) => (
              <option key={i.label} value={i.mm ?? ''}>
                {i.label}
              </option>
            ))}
          </select>
        </div>
      </details>
      <p className="muted">Units: {units.unitSystem}</p>
    </div>
  );
}

function Boundary({
  dispatch,
}: {
  readonly dispatch: (p: Record<string, unknown>) => string | null;
}) {
  const { doc } = useAppState();
  const existing = doc.site.boundary;
  const [rows, setRows] = useState<string[]>(
    () =>
      existing?.calls?.map((c) =>
        c.kind === 'line' && c.bearing && c.distance
          ? `${formatBearing(c.bearing)} ${Math.round((c.distance / FT) * 1000) / 1000}'`
          : '',
      ) ?? ['', '', '', ''],
  );
  const [message, setMessage] = useState<string | null>(null);
  const parsed = useMemo(() => {
    const calls: SurveyCall[] = [];
    const errors: string[] = [];
    rows.forEach((r, i) => {
      if (r.trim() === '') return;
      const c = parseCall(r);
      if (c.ok) calls.push(c.call);
      else errors.push(`Line ${i + 1}: ${c.message}`);
    });
    return { calls, errors };
  }, [rows]);
  const walk = useMemo(
    () => (parsed.calls.length >= 2 ? traverse(parsed.calls) : null),
    [parsed.calls],
  );

  const draw = (): void => {
    if (parsed.errors.length > 0) return setMessage(parsed.errors[0]!);
    if (!walk || walk.polygon.length < 3)
      return setMessage('A boundary needs at least three calls that go somewhere');
    const err = dispatch({
      boundary: {
        polygon: walk.polygon,
        source: 'metesAndBounds',
        calls: parsed.calls,
        pointOfBeginning: { x: 0, y: 0 },
        closureError: walk.closureError,
      },
    });
    setMessage(err);
  };

  return (
    <details open>
      <summary>Property boundary</summary>
      <p className="muted">One call a line, like N12-30-15E 125.40' or CURVE R=100' L=50' RIGHT</p>
      {rows.map((r, i) => (
        <div className="call-row" key={i}>
          <input
            aria-label={`Call ${i + 1}`}
            data-testid={`site-call-${i}`}
            value={r}
            onChange={(e) => setRows(rows.map((x, k) => (k === i ? e.target.value : x)))}
            onKeyDown={(e) => e.stopPropagation()}
          />
          <button
            type="button"
            aria-label={`Remove call ${i + 1}`}
            onClick={() => setRows(rows.filter((_, k) => k !== i))}
          >
            ×
          </button>
        </div>
      ))}
      <div className="button-row">
        <button type="button" data-testid="site-add-call" onClick={() => setRows([...rows, ''])}>
          Add call
        </button>
        <button type="button" data-testid="site-draw-boundary" onClick={draw}>
          Draw boundary
        </button>
        {existing && (
          <button
            type="button"
            data-testid="site-clear-boundary"
            onClick={() => dispatch({ boundary: null, setbacks: [] })}
          >
            Remove
          </button>
        )}
      </div>
      {parsed.errors.map((e) => (
        <p key={e} className="field-error" role="alert">
          {e}
        </p>
      ))}
      {walk && (
        <p className="muted" data-testid="site-closure">
          Closes within {showLength(walk.closureError, doc.settings)} (
          {ratioText(walk.precisionRatio)})
          {walk.precisionRatio < 5000 ? ': worse than 1:5,000, check the calls' : ''}
        </p>
      )}
      {message && (
        <p className="field-error" role="alert">
          {message}
        </p>
      )}
      {existing && (
        <p className="muted" data-testid="site-area">
          Lot: {Math.round((polygonArea({ outer: existing.polygon }) / 92_903.04) * 10) / 10} sq ft
        </p>
      )}
    </details>
  );
}

function Setbacks({
  dispatch,
}: {
  readonly dispatch: (p: Record<string, unknown>) => string | null;
}) {
  const { doc } = useAppState();
  const boundary = doc.site.boundary!;
  const n = boundary.polygon.length;
  const dist = (i: number): number =>
    doc.site.setbacks.find((s) => s.edgeIndex === i)?.distance ?? 0;
  const set = (i: number, mm: number): string | null =>
    dispatch({
      setbacks: [
        ...doc.site.setbacks.filter((s) => s.edgeIndex !== i),
        ...(mm > 0 ? [{ edgeIndex: i, distance: mm }] : []),
      ].sort((a, b) => a.edgeIndex - b.edgeIndex),
    });
  const buildable = buildableArea(boundary.polygon, doc.site.setbacks);
  return (
    <details open>
      <summary>Setbacks</summary>
      {boundary.polygon.map((a, i) => {
        const b = boundary.polygon[(i + 1) % n]!;
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 1) return null;
        return (
          <TextField
            key={i}
            label={`Edge ${i + 1} (${showLength(len, doc.settings)})`}
            value={dist(i) > 0 ? showLength(dist(i), doc.settings) : '0'}
            testId={`site-setback-${i}`}
            onCommit={(t) => {
              const v =
                t.trim() === '0' ? { ok: true as const, mm: 0 } : readLength(t, doc.settings);
              return v.ok ? set(i, v.mm) : v.message;
            }}
          />
        );
      })}
      <p className="muted" data-testid="site-buildable">
        Buildable:{' '}
        {Math.round((buildable.reduce((s, p) => s + polygonArea(p), 0) / 92_903.04) * 10) / 10} sq
        ft
      </p>
    </details>
  );
}

function Terrain({
  dispatch,
  tools,
}: {
  readonly dispatch: (p: Record<string, unknown>) => string | null;
  readonly tools: ToolManager;
}) {
  const { doc } = useAppState();
  const t = doc.site.terrain;
  const [text, setText] = useState('');
  const [unit, setUnit] = useState<'ft' | 'm'>(doc.settings.unitSystem === 'metric' ? 'm' : 'ft');
  const [message, setMessage] = useState<string | null>(null);
  const importPoints = (): void => {
    const r = parseSurveyCsv(text, unit);
    if (r.points.length < 3)
      return setMessage(`Found ${r.points.length} points; a surface needs at least 3`);
    const err = dispatch({ terrain: { kind: 'tin', points: r.points } });
    setMessage(
      err ??
        (r.skipped.length
          ? `Imported ${r.points.length} points; skipped ${r.skipped.length} lines`
          : `Imported ${r.points.length} points`),
    );
    if (!err) setText('');
  };
  return (
    <details open>
      <summary>Terrain</summary>
      <p data-testid="site-terrain-kind">
        {t.kind === 'flat' && `Flat, ${showLength(t.elevation, doc.settings)}`}
        {t.kind === 'plane' &&
          `Plane: ${(t.slopeX * 100).toFixed(1)}% across x, ${(t.slopeY * 100).toFixed(1)}% across y`}
        {t.kind === 'tin' && `Surveyed: ${t.points.length} points`}
      </p>
      <div className="button-row">
        <button
          type="button"
          data-testid="site-terrain-flat"
          onClick={() => dispatch({ terrain: { kind: 'flat', elevation: 0 } })}
        >
          Flat
        </button>
        <button
          type="button"
          data-testid="site-terrain-slope"
          onClick={() =>
            dispatch({
              terrain: { kind: 'plane', origin: { x: 0, y: 0, z: 0 }, slopeX: 0.05, slopeY: 0 },
            })
          }
        >
          5% slope
        </button>
        <button type="button" data-testid="tool-spot" onClick={() => tools.activate('spot')}>
          Spot elevations
        </button>
      </div>
      <label className="field">
        Survey points (x, y, z a line)
        <textarea
          data-testid="site-points"
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
        />
      </label>
      <div className="button-row">
        <select
          aria-label="Survey units"
          value={unit}
          onChange={(e) => setUnit(e.target.value as 'ft' | 'm')}
        >
          <option value="ft">feet</option>
          <option value="m">metres</option>
        </select>
        <button type="button" data-testid="site-import-points" onClick={importPoints}>
          Import points
        </button>
      </div>
      {message && (
        <p className="muted" role="status" data-testid="site-terrain-message">
          {message}
        </p>
      )}
    </details>
  );
}

function Location({
  dispatch,
}: {
  readonly dispatch: (p: Record<string, unknown>) => string | null;
}) {
  const app = useApp();
  const { doc, siteView } = useAppState();
  const loc = doc.site.location;
  const num = (t: string): number | null =>
    t.trim() !== '' && Number.isFinite(Number(t)) ? Number(t) : null;
  const sun =
    loc && siteView.sun.on
      ? sunPosition(
          localHourToUtcMs(siteView.sun.date, siteView.sun.hour, loc.lon),
          loc.lat,
          loc.lon,
        )
      : null;
  return (
    <details open>
      <summary>Location and sun</summary>
      <TextField
        label="Latitude (°)"
        value={loc ? String(loc.lat) : ''}
        testId="site-lat"
        onCommit={(t) => {
          const v = num(t);
          if (v === null || v < -90 || v > 90) return 'Enter a latitude from -90 to 90';
          return dispatch({ location: { lat: v, lon: loc?.lon ?? 0 } });
        }}
      />
      <TextField
        label="Longitude (°)"
        value={loc ? String(loc.lon) : ''}
        testId="site-lon"
        onCommit={(t) => {
          const v = num(t);
          if (v === null || v < -180 || v > 180) return 'Enter a longitude from -180 to 180';
          return dispatch({ location: { lat: loc?.lat ?? 0, lon: v } });
        }}
      />
      <TextField
        label="True north (° from project +y)"
        value={String(Math.round(((doc.site.trueNorthAngle * 180) / Math.PI) * 1000) / 1000)}
        testId="site-north"
        onCommit={(t) => {
          const v = num(t);
          return v === null
            ? 'Enter a number of degrees'
            : dispatch({ trueNorthAngle: (v * Math.PI) / 180 });
        }}
      />
      <label className="field field-check">
        <input
          type="checkbox"
          data-testid="site-sun"
          disabled={!loc}
          checked={siteView.sun.on}
          onChange={(e) => app.setSiteView({ sun: { on: e.target.checked } })}
        />
        Light the scene from the sun {loc ? '' : '(set the location first)'}
      </label>
      {siteView.sun.on && (
        <>
          <label className="field">
            Date
            <input
              type="date"
              data-testid="site-sun-date"
              value={siteView.sun.date}
              onChange={(e) => e.target.value && app.setSiteView({ sun: { date: e.target.value } })}
              onKeyDown={(e) => e.stopPropagation()}
            />
          </label>
          <label className="field">
            Hour
            <input
              type="range"
              min={0}
              max={24}
              step={0.25}
              data-testid="site-sun-hour"
              value={siteView.sun.hour}
              onChange={(e) => app.setSiteView({ sun: { hour: Number(e.target.value) } })}
            />
            <span>{siteView.sun.hour.toFixed(2)} h</span>
          </label>
          {sun && (
            <p className="muted" data-testid="site-sun-position">
              Sun: {Math.round(sun.azimuth)}° from north, {Math.round(sun.elevation)}° up
            </p>
          )}
        </>
      )}
    </details>
  );
}

/** Things to trace over: a surveyor's DXF, or a picture of a plat or site plan, kept inside the project file. */
function Underlays({ tools }: { readonly tools: ToolManager }) {
  const app = useApp();
  const { doc } = useAppState();
  const list = doc.site.underlays;
  const update = (payload: Record<string, unknown>, coalesce?: string): void => {
    const r = app.bus.dispatch({
      type: 'underlay.update',
      payload: payload as never,
      ...(coalesce ? { coalesceKey: coalesce } : {}),
    });
    if (!r.ok) app.notify('error', r.error.message);
  };
  return (
    <details open data-testid="underlays">
      <summary>Underlay (DXF or picture)</summary>
      <label className="field">
        <span>Import a DXF, PDF, PNG or JPEG to trace over</span>
        <input
          type="file"
          accept=".dxf,.png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"
          data-testid="underlay-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            void f.arrayBuffer().then((b) => {
              const bytes = new Uint8Array(b);
              if (/\.dxf$/i.test(f.name)) void app.importDxf(f.name, bytes);
              else if (/\.pdf$/i.test(f.name) || bytes.subarray(0, 4).join() === '37,80,68,70')
                void app.importPdf(f.name, bytes);
              else app.importImage(f.name, bytes);
            });
          }}
        />
      </label>
      <ul className="views-list">
        {list.map((u, i) => (
          <li key={u.id} data-testid="underlay-row">
            <span>
              Underlay {i + 1} <span className="muted">({u.kind})</span>
            </span>
            {u.kind === 'image' ? (
              <>
                <label className="inline">
                  <span className="muted">Opacity</span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={u.opacity}
                    aria-label={`Opacity of underlay ${i + 1}`}
                    onChange={(e) =>
                      update(
                        { id: u.id, opacity: Number(e.target.value) },
                        `underlay.opacity:${u.id}`,
                      )
                    }
                  />
                </label>
                <button
                  type="button"
                  data-testid="underlay-calibrate"
                  onClick={() => tools.activate('calibrate', u.id)}
                >
                  Calibrate…
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="link"
              aria-label={`Remove underlay ${i + 1}`}
              onClick={() => {
                const r = app.bus.dispatch({ type: 'underlay.remove', payload: { id: u.id } });
                if (!r.ok) app.notify('error', r.error.message);
              }}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
