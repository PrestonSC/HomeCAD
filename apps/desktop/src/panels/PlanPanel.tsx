import { useEffect, useMemo, useState } from 'react';
import { useAppState } from '../app/app-context';
import { ViewportPanel, type ViewportBridge } from '../viewport/ViewportPanel';

/** Where the plan is cut, above the level's floor: about 4 ft, so windows show and wall tops do not (drawings-and-elevations.md). */
export const PLAN_CUT_HEIGHT_MM = 1200;

/** The 2D tab: a straight-down orthographic view of one level, cut at a height so you see the floor plan, with pan and zoom only. */
export function PlanPanel({ bridge }: { readonly bridge: ViewportBridge }) {
  const { doc } = useAppState();
  const levels = useMemo(
    () =>
      Object.values(doc.levels)
        .map((l) => ({ ...l, structure: doc.structures[l.structureId]?.name ?? '' }))
        .sort((a, b) => a.elevation - b.elevation),
    [doc.levels, doc.structures],
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const level = levels.find((l) => l.id === chosen) ?? levels[0];
  const elevation = level?.elevation ?? 0;

  useEffect(() => {
    bridge.setCut({ elevation, height: PLAN_CUT_HEIGHT_MM });
    return () => bridge.setCut(null);
  }, [bridge, elevation]);

  return (
    <div className="plan-panel" data-testid="plan-panel">
      <div className="plan-toolbar">
        <label>
          Level{' '}
          <select
            aria-label="Level"
            value={level?.id ?? ''}
            disabled={levels.length === 0}
            data-testid="plan-level"
            onChange={(e) => setChosen(e.target.value)}
          >
            {levels.length === 0 ? <option value="">Site (no levels yet)</option> : null}
            {levels.map((l) => (
              <option key={l.id} value={l.id}>
                {l.structure ? `${l.structure} · ` : ''}
                {l.name || 'Level'}
              </option>
            ))}
          </select>
        </label>
        <span className="muted">Cut {Math.round(PLAN_CUT_HEIGHT_MM / 25.4)}″ above the floor</span>
      </div>
      <ViewportPanel bridge={bridge} mode="plan" />
    </div>
  );
}
