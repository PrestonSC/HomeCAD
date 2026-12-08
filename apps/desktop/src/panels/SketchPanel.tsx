import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useApp, useAppState } from '../app/app-context';
import { sketchesOf } from '../app/sketch';
import type { ToolManager } from '../tools/tool-manager';
import { ViewportPanel, type ViewportBridge } from '../viewport/ViewportPanel';
import { PLAN_CUT_HEIGHT_MM } from './PlanPanel';

/**
 * The Sketch tab: a flat drawing pane for sketches. Opening it starts the sketch-lines tool; what is drawn is kept in the project and
 * shows in the 3D and Plan views too, where each sketch can be hidden or shown again. The floor plan under it (cut like the Plan tab) is
 * there to trace over.
 */
export function SketchPanel({
  bridge,
  tools,
}: {
  readonly bridge: ViewportBridge;
  readonly tools: ToolManager;
}) {
  const app = useApp();
  const { doc, activeLevelId } = useAppState();
  const s = useSyncExternalStore(tools.subscribe, tools.getState);
  const levels = useMemo(
    () => Object.values(doc.levels).sort((a, b) => a.elevation - b.elevation),
    [doc.levels],
  );
  const level = levels.find((l) => l.id === activeLevelId) ?? levels[0];
  const elevation = level?.elevation ?? 0;
  const sketches = sketchesOf(doc);

  useEffect(() => {
    bridge.setCut({ elevation, height: PLAN_CUT_HEIGHT_MM });
    return () => bridge.setCut(null);
  }, [bridge, elevation]);

  // opening the tab starts drawing; leaving it puts a sketch tool down
  useEffect(() => {
    if (tools.getState().toolId === null) tools.activate('sketch-line');
    return () => {
      if (tools.getState().toolId?.startsWith('sketch-')) tools.activate(null);
    };
  }, [tools]);

  const setHidden = (id: string, hidden: boolean): void => {
    const a = doc.annotations[id];
    if (a)
      void app.bus.dispatch({
        type: 'annotation.update',
        payload: { annotation: { ...a, hidden } },
      });
  };
  const allHidden = sketches.length > 0 && sketches.every((k) => k.hidden);

  return (
    <div className="sketch-panel" data-testid="sketch-panel">
      <div className="sketch-toolbar plan-toolbar">
        <strong>Sketch</strong>
        <button
          type="button"
          data-testid="sketch-tool-line"
          aria-pressed={s.toolId === 'sketch-line'}
          onClick={() => tools.activate('sketch-line')}
        >
          Lines
        </button>
        <button
          type="button"
          data-testid="sketch-tool-rect"
          aria-pressed={s.toolId === 'sketch-rect'}
          onClick={() => tools.activate('sketch-rect')}
        >
          Rectangle
        </button>
        <button
          type="button"
          data-testid="sketch-tool-select"
          aria-pressed={s.toolId === null}
          onClick={() => tools.activate(null)}
        >
          Select
        </button>
        <label>
          Level{' '}
          <select
            aria-label="Level"
            value={level?.id ?? ''}
            disabled={levels.length === 0}
            onChange={(e) => app.setActiveLevel(e.target.value)}
          >
            {levels.length === 0 ? <option value="">Site (no levels yet)</option> : null}
            {levels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name || 'Level'}
              </option>
            ))}
          </select>
        </label>
        {sketches.length > 0 ? (
          <button
            type="button"
            data-testid="sketch-toggle-all"
            onClick={() => {
              for (const k of sketches) if (k.hidden === !allHidden) setHidden(k.id, !allHidden);
            }}
          >
            {allHidden ? 'Show all in the views' : 'Hide all in the views'}
          </button>
        ) : null}
        <span className="sketch-list" data-testid="sketch-list">
          {sketches.map((k) => (
            <span key={k.id} className="sketch-chip" data-hidden={k.hidden}>
              {k.label}
              <button
                type="button"
                className="icon-btn"
                data-testid={`sketch-toggle-${k.id}`}
                aria-label={`${k.hidden ? 'Show' : 'Hide'} ${k.label} in the views`}
                title={k.hidden ? 'Show in the views' : 'Hide in the views'}
                onClick={() => setHidden(k.id, !k.hidden)}
              >
                {k.hidden ? 'Show' : 'Hide'}
              </button>
            </span>
          ))}
        </span>
      </div>
      <ViewportPanel bridge={bridge} mode="plan" />
    </div>
  );
}
