import type { SnapKind } from '@homecad/geometry';
import { ALL_SNAPS } from '@homecad/geometry';
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { FIXTURE_KINDS, FIXTURES, type FixtureGroup } from '@homecad/assemblies';
import { useAppState } from '../app/app-context';
import { ASSEMBLY_KINDS, buildToolId } from './assembly-tool';
import { TOOL_NAMES, type ToolId, type ToolManager } from './tool-manager';

interface ToolItem {
  readonly id: ToolId;
  readonly label: string;
  readonly key?: string;
  /** A heading this item sits under in a long menu. */
  readonly section?: string;
}
interface ToolGroup {
  readonly id: string;
  readonly label: string;
  readonly items: readonly ToolItem[];
}

const fixturesIn = (g: FixtureGroup): string[] =>
  FIXTURE_KINDS.filter((k) => FIXTURES[k].group === g);

/** Puts the items of a long menu under a heading. */
const sectioned = (section: string, items: readonly ToolItem[]): ToolItem[] =>
  items.map((i) => ({ ...i, section }));

const build = (kinds: readonly string[]): ToolItem[] =>
  ASSEMBLY_KINDS.filter((k) => kinds.includes(k.kind)).map((k) => ({
    id: buildToolId(k.kind),
    label: k.label,
  }));

/** What each menu is for, shown when the pointer rests on its button. */
const GROUP_HELP: Readonly<Record<string, string>> = {
  parts: 'Place single boards, sheets, blocks and fasteners from the Catalog',
  modify: 'Move, copy, rotate, mirror and repeat what is selected',
  outdoor: 'Decks, patios, fences, pools, paths, trees and the ground around the house',
  sketch: 'Quick lines and shapes to trace over before building',
  building: 'Walls, floors, roofs, doors, windows, stairs, closets and cabinets',
  plumbing: 'Fixtures, pipe runs, water heaters and drains',
  electrical: 'Boxes, outlets, switches, lights, panels and cable',
  hvac: 'Furnaces, ducts, vents, fans and gas lines',
  lowvoltage: 'Network, phone, coax and security wiring',
  cut: 'Cut openings in, trim and split parts',
};

/** The tools, in the menus they live in (ui-ux.md §1). Select is on its own: it is what you come back to. */
const GROUPS: readonly ToolGroup[] = [
  {
    id: 'parts',
    label: 'Parts',
    items: [
      { id: 'place', label: 'Place part', key: 'P' },
      { id: 'fastener', label: 'Place fastener' },
      { id: 'speakers-5.1', label: 'Speakers 5.1' },
      { id: 'speakers-7.1', label: 'Speakers 7.1' },
      { id: 'speakers-5.1.2', label: 'Speakers 5.1.2' },
      { id: 'speakers-7.1.4', label: 'Speakers 7.1.4' },
    ],
  },
  {
    id: 'modify',
    label: 'Modify',
    items: [
      { id: 'move', label: 'Move', key: 'M' },
      { id: 'copy', label: 'Copy', key: 'C' },
      { id: 'rotate', label: 'Rotate', key: 'R' },
      { id: 'mirror', label: 'Mirror' },
      { id: 'array', label: 'Array', key: 'A' },
      { id: 'layout', label: 'Layout' },
      { id: 'polar', label: 'Polar array' },
      { id: 'stretch-wall', label: 'Stretch wall end' },
    ],
  },
  {
    id: 'outdoor',
    label: 'Outdoor',
    items: build([
      'deck',
      'stair',
      'railing',
      'fence',
      'patio',
      'slab',
      'footing',
      'tree',
      'yardZone',
      'groundPaint',
      'path',
      'masonryWall',
      'retainingWall',
      'pool',
    ]),
  },
  {
    id: 'sketch',
    label: 'Sketch',
    items: [
      { id: 'sketch-line', label: 'Sketch lines' },
      { id: 'sketch-rect', label: 'Sketch a rectangle' },
    ],
  },
  {
    id: 'building',
    label: 'Building',
    items: build([
      'wall',
      'interiorWall',
      'door',
      'window',
      'cased',
      'closet',
      'floor',
      'foundation',
      'cabinetRun',
    ]),
  },
  {
    id: 'plumbing',
    label: 'Plumbing',
    items: [
      ...build(fixturesIn('Plumbing')),
      { id: 'pipe-cold', label: 'Cold water pipe' },
      { id: 'pipe-hot', label: 'Hot water pipe' },
      { id: 'pipe-drain', label: 'Drain pipe' },
      { id: 'pipe-vent', label: 'Vent pipe' },
    ],
  },
  {
    id: 'electrical',
    label: 'Electrical',
    items: [
      ...sectioned(
        'Boxes and ceiling lights',
        build(['wallBox', 'ceilingMount', 'ceilingRecessed']),
      ),
      ...sectioned(
        'Service and panels',
        build([
          'panel',
          'subpanel',
          'disconnect',
          'meter',
          'utilityPole',
          'servicePole',
          'transformer',
          'rack',
        ]),
      ),
      ...sectioned(
        'Receptacles and switches',
        build([
          'receptacle',
          'gfciReceptacle',
          'outdoorReceptacle',
          'rangeOutlet',
          'dryerOutlet',
          'switch',
          'switch3way',
          'dimmer',
        ]),
      ),
      ...sectioned(
        'Lights, fans and alarms',
        build(
          fixturesIn('Electrical').filter(
            (k) =>
              ![
                'panel',
                'subpanel',
                'disconnect',
                'meter',
                'utilityPole',
                'servicePole',
                'transformer',
                'receptacle',
                'gfciReceptacle',
                'outdoorReceptacle',
                'rangeOutlet',
                'dryerOutlet',
                'switch',
                'switch3way',
                'dimmer',
              ].includes(k),
          ),
        ),
      ),
      ...sectioned('Cable', [
        { id: 'cable-power', label: 'Electrical cable' },
        { id: 'cable-conduit', label: 'Conduit' },
      ]),
    ],
  },
  {
    id: 'hvac',
    label: 'HVAC and gas',
    items: [
      ...build(fixturesIn('HVAC and gas')),
      { id: 'duct-supply', label: 'Supply duct' },
      { id: 'duct-return', label: 'Return duct' },
      { id: 'duct-exhaust', label: 'Exhaust duct' },
      { id: 'pipe-gas', label: 'Gas pipe' },
    ],
  },
  {
    id: 'lowvoltage',
    label: 'Low voltage',
    items: [...build(fixturesIn('Low voltage')), { id: 'cable-low', label: 'Low-voltage cable' }],
  },
  {
    id: 'cut',
    label: 'Cut',
    items: [
      { id: 'miter', label: 'Miter' },
      { id: 'bevel', label: 'Bevel' },
      { id: 'hole', label: 'Hole' },
      { id: 'notch', label: 'Notch' },
      { id: 'trim', label: 'Trim to face' },
      { id: 'extend', label: 'Extend to face' },
    ],
  },
];

/** A drop-down of tools: one button that opens a list, and says which of its tools is active. */
function ToolMenu({
  group,
  active,
  onPick,
}: {
  readonly group: ToolGroup;
  readonly active: ToolId | null;
  readonly onPick: (id: ToolId) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const current = group.items.find((i) => i.id === active);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent): void => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  return (
    <div
      className="tool-group"
      data-tool-group={group.id}
      ref={wrap}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
          wrap.current?.querySelector('button')?.focus();
        }
      }}
    >
      <button
        type="button"
        className="tool-group-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-pressed={current !== undefined}
        data-testid={`tool-menu-${group.id}`}
        title={GROUP_HELP[group.id]}
        onClick={() => setOpen(!open)}
      >
        {current ? `${group.label}: ${current.label}` : group.label}
        <span aria-hidden="true" className="caret">
          ▾
        </span>
      </button>
      <div className="tool-menu" role="menu" aria-label={group.label} hidden={!open}>
        {group.items.map((item, n) => (
          <Fragment key={item.id}>
            {item.section && item.section !== group.items[n - 1]?.section ? (
              <div className="tool-menu-heading" role="presentation">
                {item.section}
              </div>
            ) : null}
            <button
              type="button"
              role="menuitem"
              className="tool-menu-item"
              aria-checked={active === item.id}
              data-testid={`tool-${item.id}`}
              title={TOOL_NAMES[item.id]}
              onClick={() => {
                setOpen(false);
                onPick(item.id);
              }}
            >
              <span>{item.label}</span>
              {item.key ? <kbd>{item.key}</kbd> : null}
            </button>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

const HINT: Record<'imperial' | 'metric', Record<string, string>> = {
  imperial: {
    length: 'Length in inches, like 42 or 3.5 (3\' 6" works too)',
    angle: 'Angle in degrees',
    point: 'Point x,y in inches, like 36,48 or @36,48',
    size: 'Width,height in inches, like 48,96',
    count: 'How many',
    spacing: 'Spacing in inches, like 16',
  },
  metric: {
    length: 'Length in mm, like 900 (2.4m works too)',
    angle: 'Angle in degrees',
    point: 'Point x,y in mm, like 900,1200 or @900,1200',
    size: 'Width,height in mm, like 1200,2400',
    count: 'How many',
    spacing: 'Spacing in mm, like 400',
  },
};

const SNAP_LABELS: Readonly<Record<SnapKind, string>> = {
  endpoint: 'Endpoints',
  midpoint: 'Midpoints',
  center: 'Centres',
  face: 'Face centres',
  edge: 'Along an edge',
  grid: 'Grid',
  perpendicular: 'Perpendicular to an edge',
  parallel: 'Parallel to an edge',
  extension: 'Extend an edge',
  axis: 'Straight along an axis',
};

/** Grid sizes in the units the project is in: whole inches and feet for imperial, millimetres and metres for metric. `auto` follows the grid lines on screen. */
const GRID_SIZES: Readonly<
  Record<'imperial' | 'metric', ReadonlyArray<{ label: string; mm: number }>>
> = {
  imperial: [
    { label: '1 in', mm: 25.4 },
    { label: '3 in', mm: 76.2 },
    { label: '6 in', mm: 152.4 },
    { label: '1 ft', mm: 304.8 },
    { label: '2 ft', mm: 609.6 },
    { label: '4 ft', mm: 1219.2 },
  ],
  metric: [
    { label: '10 mm', mm: 10 },
    { label: '25 mm', mm: 25 },
    { label: '100 mm', mm: 100 },
    { label: '500 mm', mm: 500 },
    { label: '1 m', mm: 1000 },
  ],
};

/** The tool palette (ui-ux.md §1): pick a tool, see what it wants next, type exact values, choose snaps and the working plane. */
export function ToolBar({
  tools,
  commandLine,
}: {
  readonly tools: ToolManager;
  readonly commandLine: RefObject<HTMLInputElement | null>;
}) {
  const s = useSyncExternalStore(tools.subscribe, tools.getState);
  const { doc } = useAppState();
  const sizes = GRID_SIZES[doc.settings.unitSystem];
  const input = commandLine.current;
  const lastTool = useRef(s.toolId);
  useEffect(() => {
    if (s.toolId !== lastTool.current && input) input.value = '';
    lastTool.current = s.toolId;
  }, [s.toolId, input]);

  const lastGrid = useRef(sizes[2]!.mm);
  useEffect(() => {
    if (s.gridSize !== null) lastGrid.current = s.gridSize;
  }, [s.gridSize]);
  const toggle = (kind: SnapKind): void => {
    const next = new Set(s.snaps);
    if (!next.delete(kind)) next.add(kind);
    tools.setSnaps(next);
  };

  return (
    <div className="toolbar" role="toolbar" aria-label="Tools" data-testid="toolbar">
      <div className="toolbar-buttons">
        <button
          type="button"
          aria-pressed={s.toolId === null}
          data-testid="tool-select"
          title="Select (V)"
          onClick={() => tools.activate(null)}
        >
          Select
        </button>
        {GROUPS.map((g) => (
          <ToolMenu key={g.id} group={g} active={s.toolId} onPick={(id) => tools.activate(id)} />
        ))}
        <span className="toolbar-sep" aria-hidden="true" />
        <div className="tool-group" data-tool-group="plane">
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
        </div>
        <span className="muted" data-testid="plane-label">
          Plane: {s.planeLabel}
        </span>
        <div className="snap-quick" role="group" aria-label="Snapping" data-testid="snap-quick">
          <label title="Snap to the grid: points land on exact multiples of the grid size">
            <input
              type="checkbox"
              data-testid="snap-grid"
              checked={s.gridSize !== null}
              onChange={(e) => tools.setGrid(e.target.checked ? lastGrid.current : null)}
            />{' '}
            Grid
          </label>
          <select
            aria-label="Grid size"
            data-testid="snap-grid-size"
            disabled={s.gridSize === null}
            title="Auto follows the grid lines you can see, so it gets finer as you zoom in"
            value={s.gridAuto ? 'auto' : String(s.gridSize ?? lastGrid.current)}
            onChange={(e) => {
              if (e.target.value === 'auto') return tools.setGridAuto(true);
              const mm = Number(e.target.value);
              lastGrid.current = mm;
              tools.setGridAuto(false);
              tools.setGrid(mm);
            }}
          >
            <option value="auto">Auto</option>
            {sizes.map((g) => (
              <option key={g.label} value={String(g.mm)}>
                {g.label}
              </option>
            ))}
          </select>
          <label title="Snap to the ends of walls and the corners of slabs, decks and boards">
            <input
              type="checkbox"
              data-testid="snap-endpoint"
              checked={s.snaps.has('endpoint')}
              onChange={() => toggle('endpoint')}
            />{' '}
            Endpoints
          </label>
          <label title="Snap to the middle of a wall or an edge">
            <input
              type="checkbox"
              data-testid="snap-midpoint"
              checked={s.snaps.has('midpoint')}
              onChange={() => toggle('midpoint')}
            />{' '}
            Midpoints
          </label>
          <label title="Keep every line straight along x or y from the last point (holding Shift does this for one click). Use it for square rooms.">
            <input
              type="checkbox"
              data-testid="snap-ortho"
              checked={s.ortho}
              onChange={(e) => tools.setOrtho(e.target.checked)}
            />{' '}
            Ortho
          </label>
          <label title="When you move something, its lowest point goes to the floor (the level you are drawing on, or 0), so it never floats or sinks">
            <input
              type="checkbox"
              data-testid="snap-floor"
              checked={s.floorSnap}
              onChange={(e) => tools.setFloorSnap(e.target.checked)}
            />{' '}
            Keep on floor
          </label>
          <button
            type="button"
            data-testid="drop-to-floor"
            title="Put the selection down on the floor now"
            onClick={() => tools.dropToFloor()}
          >
            Drop to floor
          </button>
        </div>
        <details className="snap-menu">
          <summary>More snaps</summary>
          <div className="snap-list">
            {[...ALL_SNAPS]
              .filter((k) => k !== 'endpoint' && k !== 'midpoint' && k !== 'grid')
              .map((k) => (
                <label key={k}>
                  <input type="checkbox" checked={s.snaps.has(k)} onChange={() => toggle(k)} />{' '}
                  {SNAP_LABELS[k]}
                </label>
              ))}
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
              placeholder={HINT[doc.settings.unitSystem][s.expects]}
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
          <span className="tool-keys muted" data-testid="tool-keys">
            Esc or right-click stops · hold Ctrl to switch snapping off · Alt+click selects
          </span>
          <button
            type="button"
            className="tool-stop"
            data-testid="tool-stop"
            onClick={() => tools.activate(null)}
          >
            Stop
          </button>
          {s.error ? (
            <span className="tool-error" role="alert" data-testid="tool-error">
              {s.error}
            </span>
          ) : null}
        </div>
      ) : (
        <div className="toolbar-prompt" data-testid="tool-message">
          <span className="muted">
            {s.message ??
              'Click something to select it, or choose a tool above. Ctrl+K searches everything.'}
          </span>
        </div>
      )}
    </div>
  );
}
