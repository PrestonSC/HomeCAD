import type { SnapKind } from '@homecad/geometry';
import { ALL_SNAPS } from '@homecad/geometry';
import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import { ASSEMBLY_KINDS, buildToolId } from './assembly-tool';
import { TOOL_NAMES, type ToolId, type ToolManager } from './tool-manager';

const BUTTONS: ReadonlyArray<{ id: ToolId | null; label: string; key?: string }> = [
  { id: null, label: 'Select', key: 'V' },
  { id: 'place', label: 'Place', key: 'P' },
  { id: 'fastener', label: 'Fastener' },
  { id: 'move', label: 'Move', key: 'M' },
  { id: 'copy', label: 'Copy', key: 'C' },
  { id: 'rotate', label: 'Rotate', key: 'R' },
  { id: 'mirror', label: 'Mirror' },
  { id: 'array', label: 'Array', key: 'A' },
  { id: 'layout', label: 'Layout' },
  { id: 'polar', label: 'Polar' },
];

const BUILD: ReadonlyArray<{ id: ToolId; label: string }> = ASSEMBLY_KINDS.map((k) => ({
  id: buildToolId(k.kind),
  label: k.label,
}));

const CUTS: ReadonlyArray<{ id: ToolId; label: string }> = [
  { id: 'miter', label: 'Miter' },
  { id: 'bevel', label: 'Bevel' },
  { id: 'hole', label: 'Hole' },
  { id: 'notch', label: 'Notch' },
  { id: 'trim', label: 'Trim to face' },
  { id: 'extend', label: 'Extend to face' },
];

const HINT: Record<string, string> = {
  length: 'Length, like 3\' 6" or 2.4m',
  angle: 'Angle in degrees',
  point: "Point x,y, like 3',4' or @3',4'",
  size: "Width,height, like 4',8'",
  count: 'How many',
  spacing: 'Spacing, like 16"',
};

const GRIDS: ReadonlyArray<{ label: string; mm: number | null }> = [
  { label: 'Off', mm: null },
  { label: '25 mm', mm: 25 },
  { label: '100 mm', mm: 100 },
  { label: '500 mm', mm: 500 },
  { label: '1 m', mm: 1000 },
];

/** The tool palette (ui-ux.md §1): pick a tool, see what it wants next, type exact values, choose snaps and the working plane. */
export function ToolBar({
  tools,
  commandLine,
}: {
  readonly tools: ToolManager;
  readonly commandLine: RefObject<HTMLInputElement | null>;
}) {
  const s = useSyncExternalStore(tools.subscribe, tools.getState);
  const input = commandLine.current;
  const lastTool = useRef(s.toolId);
  useEffect(() => {
    if (s.toolId !== lastTool.current && input) input.value = '';
    lastTool.current = s.toolId;
  }, [s.toolId, input]);

  const toggle = (kind: SnapKind): void => {
    const next = new Set(s.snaps);
    if (!next.delete(kind)) next.add(kind);
    tools.setSnaps(next);
  };

  return (
    <div className="toolbar" role="toolbar" aria-label="Tools" data-testid="toolbar">
      <div className="toolbar-buttons">
        {BUTTONS.map((b) => (
          <button
            key={b.label}
            type="button"
            aria-pressed={s.toolId === b.id}
            data-testid={`tool-${b.id ?? 'select'}`}
            title={b.key ? `${b.label} (${b.key})` : b.label}
            onClick={() => tools.activate(b.id)}
          >
            {b.label}
          </button>
        ))}
        <span className="toolbar-sep" aria-hidden="true" />
        {BUILD.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={s.toolId === c.id}
            data-testid={`tool-${c.id}`}
            title={TOOL_NAMES[c.id]}
            onClick={() => tools.activate(c.id)}
          >
            {c.label}
          </button>
        ))}
        <span className="toolbar-sep" aria-hidden="true" />
        {CUTS.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={s.toolId === c.id}
            data-testid={`tool-${c.id}`}
            title={TOOL_NAMES[c.id]}
            onClick={() => tools.activate(c.id)}
          >
            {c.label}
          </button>
        ))}
        <span className="toolbar-sep" aria-hidden="true" />
        <button
          type="button"
          aria-pressed={s.toolId === 'plane'}
          data-testid="tool-plane"
          title={TOOL_NAMES.plane}
          onClick={() => tools.activate('plane')}
        >
          Plane from face
        </button>
        <button
          type="button"
          data-testid="plane-reset"
          title="Back to the level floor"
          onClick={() => tools.resetPlane()}
        >
          Floor
        </button>
        <span className="muted" data-testid="plane-label">
          Plane: {s.planeLabel}
        </span>
        <details className="snap-menu">
          <summary>Snaps</summary>
          <div className="snap-list">
            {[...ALL_SNAPS].map((k) => (
              <label key={k}>
                <input type="checkbox" checked={s.snaps.has(k)} onChange={() => toggle(k)} /> {k}
              </label>
            ))}
            <label>
              Grid{' '}
              <select
                aria-label="Grid"
                value={s.gridSize ?? ''}
                onChange={(e) =>
                  tools.setGrid(e.target.value === '' ? null : Number(e.target.value))
                }
              >
                {GRIDS.map((g) => (
                  <option key={g.label} value={g.mm ?? ''}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </details>
      </div>
      {s.toolId ? (
        <div className="toolbar-prompt" data-testid="tool-prompt">
          <strong>{s.name}</strong>
          <span>{s.prompt}</span>
          {s.expects ? (
            <input
              ref={commandLine}
              className="command-line"
              data-testid="command-line"
              aria-label="Command line"
              placeholder={HINT[s.expects]}
              autoComplete="off"
              spellCheck={false}
              onKeyDown={(e) => {
                e.stopPropagation(); // typing here must not trigger single-key shortcuts
                if (e.key === 'Enter') {
                  const text = e.currentTarget.value;
                  if (text.trim() === '') return void tools.confirm();
                  if (tools.numeric(text) === null) e.currentTarget.value = '';
                } else if (e.key === 'Escape') {
                  e.currentTarget.blur();
                  tools.cancel();
                }
              }}
            />
          ) : null}
          {s.error ? (
            <span className="tool-error" role="alert" data-testid="tool-error">
              {s.error}
            </span>
          ) : null}
        </div>
      ) : (
        <div className="toolbar-prompt" data-testid="tool-message">
          <span className="muted">{s.message ?? 'Select something, or choose a tool.'}</span>
        </div>
      )}
    </div>
  );
}
