import { useState } from 'react';
import { useAppState } from '../app/app-context';
import { safeName } from '../app/file-names';
import { DEFAULT_LOOK, LOOK_PRESETS, type RenderLook } from '../viewport/render-look';
import { ViewportPanel, type ViewportBridge } from '../viewport/ViewportPanel';

/**
 * The Render tab: the model on its own, with no grid, guides or outlines, lit the way you set it up: a sky, a sun you aim, ambient light,
 * shadows and exposure. Start from a preset, then adjust. The look is remembered on this computer; "Save picture" writes a PNG.
 */
export function RenderPanel({ bridge }: { readonly bridge: ViewportBridge }) {
  const { doc } = useAppState();
  const [look, setLookState] = useState<RenderLook>(bridge.look);
  const [open, setOpen] = useState(true);
  const set = (patch: Partial<RenderLook>): void => {
    const next = { ...look, ...patch };
    setLookState(next);
    bridge.setLook(next);
  };
  const slider = (
    key: 'sunAzimuth' | 'sunElevation' | 'sunIntensity' | 'ambient' | 'exposure',
    label: string,
    min: number,
    max: number,
    step: number,
    unit = '',
  ) => (
    <label className="render-row">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={look[key]}
        data-testid={`render-${key}`}
        onChange={(e) => set({ [key]: Number(e.target.value) })}
      />
      <output>
        {look[key]}
        {unit}
      </output>
    </label>
  );
  const color = (key: 'skyTop' | 'skyHorizon' | 'groundColor', label: string) => (
    <label className="render-row">
      <span>{label}</span>
      <input
        type="color"
        value={look[key]}
        data-testid={`render-${key}`}
        onChange={(e) => set({ [key]: e.target.value })}
      />
    </label>
  );
  const check = (key: 'shadows' | 'ground' | 'terrain', label: string, title?: string) => (
    <label className="render-row" title={title}>
      <span>{label}</span>
      <input
        type="checkbox"
        checked={look[key]}
        data-testid={`render-${key}`}
        onChange={(e) => set({ [key]: e.target.checked })}
      />
    </label>
  );
  return (
    <div className="render-panel" data-testid="render-panel">
      <ViewportPanel bridge={bridge} mode="render" />
      <button
        type="button"
        className="render-toggle"
        data-testid="render-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Hide scene settings' : 'Scene settings'}
      </button>
      {open && (
        <aside
          className="render-controls"
          aria-label="Scene settings"
          data-testid="render-controls"
        >
          <h3>Scene</h3>
          <div className="render-presets" role="group" aria-label="Presets">
            {LOOK_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`render-preset-${p.id}`}
                onClick={() => set({ ...DEFAULT_LOOK, ...p.look })}
              >
                {p.label}
              </button>
            ))}
          </div>
          <h4>Sky</h4>
          {color('skyTop', 'Top')}
          {color('skyHorizon', 'Horizon')}
          <h4>Light</h4>
          {slider('sunAzimuth', 'Sun heading', 0, 360, 5, '°')}
          {slider('sunElevation', 'Sun height', 1, 90, 1, '°')}
          {slider('sunIntensity', 'Sun strength', 0, 3, 0.1)}
          {slider('ambient', 'Sky light', 0, 3, 0.1)}
          {slider('exposure', 'Exposure', 0.3, 2, 0.05)}
          {check('shadows', 'Shadows')}
          <h4>Ground</h4>
          {check('terrain', 'Show the site’s ground')}
          {check(
            'ground',
            'Flat ground disc',
            'A plain ground under everything. It hides anything dug below ground, like a pool, so leave it off for those.',
          )}
          {look.ground && color('groundColor', 'Ground colour')}
          <div className="render-actions">
            <button
              type="button"
              data-testid="render-save"
              onClick={() => void bridge.savePicture(`${safeName(doc.name)}.png`)}
            >
              Save picture…
            </button>
            <button
              type="button"
              data-testid="render-reset"
              onClick={() => set({ ...DEFAULT_LOOK })}
            >
              Reset
            </button>
          </div>
          <p className="muted">
            The grid, guides and selection outlines are hidden here. Drag to orbit, scroll to zoom.
          </p>
        </aside>
      )}
    </div>
  );
}
