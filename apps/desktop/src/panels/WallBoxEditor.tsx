import { BOX_HEIGHTS, decodeDevice, encodeDevice, parseModel } from '@homecad/assemblies';
import type { Assembly, ProjectDocument } from '@homecad/core';
import { invertTransform } from '@homecad/core';
import { worldTransformOf } from '@homecad/assemblies';
import type { AppController } from '../app/app-controller';
import { snapBoxToStud, studExtentsOf } from '../tools/stud-snap';
import { SwitchLinks } from './SwitchLinks';
import { readLength, showLength } from './fields';
import { TextField } from './TextField';

const DEVICE_CHOICES = [
  { id: 'blank', label: 'Empty (blank plate)' },
  { id: 'duplex15', label: 'Receptacle, 15 A' },
  { id: 'duplex20', label: 'Receptacle, 20 A (T-slot)' },
  { id: 'gfci15', label: 'GFCI receptacle, 15 A' },
  { id: 'gfci20', label: 'GFCI receptacle, 20 A (T-slot)' },
  { id: 'switch15', label: 'Switch, 15 A' },
  { id: 'switch20', label: 'Switch, 20 A' },
  { id: 'switch3way', label: '3-way switch' },
  { id: 'switch4way', label: '4-way switch (between two 3-ways)' },
  { id: 'dimmer', label: 'Dimmer' },
  { id: 'rj45', label: 'Data jack, RJ45 (Cat 6)' },
  { id: 'rj45x2', label: 'Dual data jack, 2 x RJ45' },
  { id: 'coax', label: 'Coax jack (F-connector)' },
];
const COLORS = [
  { id: '#f2f2ee', label: 'White' },
  { id: '#efe6cf', label: 'Ivory' },
  { id: '#e8dcc0', label: 'Light almond' },
  { id: '#a5a9ad', label: 'Gray' },
  { id: '#5b4636', label: 'Brown' },
  { id: '#232427', label: 'Black' },
];

const BOXES = [
  { id: 'electrical.box.new-work-1gang', label: '1-gang box (new work)' },
  { id: 'electrical.box.new-work-2gang', label: '2-gang box (new work)' },
  { id: 'electrical.box.new-work-3gang', label: '3-gang box (new work)' },
  { id: 'electrical.box.new-work-4gang', label: '4-gang box (new work)' },
  { id: 'electrical.box.old-work-1gang', label: '1-gang box (old work)' },
  { id: 'electrical.box.old-work-2gang', label: '2-gang box (old work)' },
  { id: 'electrical.low-voltage.box-ring', label: 'Low-voltage bracket, 1-gang (orange)' },
  { id: 'electrical.low-voltage.box-ring-2gang', label: 'Low-voltage bracket, 2-gang (orange)' },
  { id: 'electrical.box.weatherproof-1gang', label: 'Weatherproof box, 1-gang' },
];

/** An electrical box on a wall: which box, how high, which face, and a button that puts it beside the nearest stud. */
export function WallBoxEditor({
  assembly,
  doc,
  app,
}: {
  readonly assembly: Assembly;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const p = assembly.params as {
    item?: string;
    offset?: number;
    height?: number;
    side?: string;
    devices?: Array<{ kind: string; amps?: number }>;
    deviceColor?: string;
    deviceStyle?: string;
    plate?: boolean;
  };
  const gangs = Math.max(
    1,
    Math.min(
      4,
      Number(
        parseModel(app.catalog().get(p.item ?? BOXES[0]!.id)?.unit?.model ?? '').args['gangs'] ?? 1,
      ),
    ),
  );
  const devices = Array.from({ length: gangs }, (_, g) =>
    encodeDevice(decodeDevice(`${p.devices?.[g]?.kind ?? 'blank'}${p.devices?.[g]?.amps ?? ''}`)),
  );
  const setDevice = (g: number, id: string): void => {
    const next = devices.map((d) => decodeDevice(d));
    next[g] = decodeDevice(id);
    patch({ devices: next.map((d) => ({ kind: d.kind, amps: d.amps })) });
  };
  const units = doc.settings;
  const patch = (more: Record<string, unknown>): void => {
    const r = app.bus.dispatch({
      type: 'assembly.updateParams',
      payload: { id: assembly.id, patch: more },
    });
    if (!r.ok) app.notify('error', r.error.message);
  };
  const widthOf = (id: string): number => app.catalog().get(id)?.unit?.size.x ?? 53;
  const hostId = assembly.host.kind === 'assembly' ? assembly.host.assemblyId : null;
  const host = hostId ? doc.assemblies[hostId] : undefined;
  /** The offset that puts a box of this width beside the nearest stud to where it is now. */
  const beside = (itemId: string): { offset: number; studSide: 'left' | 'right' } | null => {
    if (!host || host.type !== 'wall') return null;
    const inv = invertTransform(worldTransformOf(doc, host));
    const studs = studExtentsOf(app.parts().parts, host.id, inv);
    const length = Number((host.params as { length?: number }).length ?? 0);
    const spot = snapBoxToStud(
      studs,
      { x: p.offset ?? 0, z: p.height ?? 0 },
      widthOf(itemId),
      length,
    );
    return spot.stud && spot.studSide !== 'none'
      ? { offset: spot.offset, studSide: spot.studSide }
      : null;
  };
  const choose = (id: string): void => {
    const o = beside(id);
    patch({ item: id, ...(o !== null ? { offset: o.offset, studSide: o.studSide } : {}) });
  };
  const presets = BOX_HEIGHTS.some((h) => Math.abs(h.mm - (p.height ?? 0)) < 0.5);
  return (
    <section className="wallbox-editor" data-testid="wallbox-editor">
      <h4>Box</h4>
      <label className="field">
        <span>Box</span>
        <select
          value={p.item ?? BOXES[0]!.id}
          data-testid="wallbox-item"
          onChange={(e) => choose(e.target.value)}
        >
          {BOXES.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Height</span>
        <select
          value={presets ? String(p.height) : 'custom'}
          data-testid="wallbox-height"
          onChange={(e) => e.target.value !== 'custom' && patch({ height: Number(e.target.value) })}
        >
          {BOX_HEIGHTS.map((h) => (
            <option key={h.mm} value={String(h.mm)}>
              {h.label}
            </option>
          ))}
          <option value="custom">Other (type below)</option>
        </select>
      </label>
      <TextField
        label="Middle of the box above the floor"
        value={showLength(p.height ?? 0, units)}
        testId="wallbox-height-text"
        onCommit={(t) => {
          const v = readLength(t, units);
          if (!v.ok) return v.message;
          patch({ height: v.mm });
          return null;
        }}
      />
      <label className="field">
        <span>Opens onto</span>
        <select
          value={p.side ?? 'interior'}
          data-testid="wallbox-side"
          onChange={(e) => patch({ side: e.target.value })}
        >
          <option value="interior">The room side</option>
          <option value="exterior">The outside</option>
        </select>
      </label>
      <h4>Devices</h4>
      <p className="muted">From the left, as you face the wall.</p>
      {devices.map((d, g) => (
        <label className="field" key={g}>
          <span>{gangs > 1 ? `Gang ${g + 1}` : 'Device'}</span>
          <select
            value={d}
            data-testid={`wallbox-device-${g}`}
            onChange={(e) => setDevice(g, e.target.value)}
          >
            {DEVICE_CHOICES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      <label className="field">
        <span>Colour</span>
        <select
          value={p.deviceColor ?? '#f2f2ee'}
          data-testid="wallbox-color"
          onChange={(e) => patch({ deviceColor: e.target.value })}
        >
          {COLORS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Style</span>
        <select
          value={p.deviceStyle ?? 'decora'}
          data-testid="wallbox-style"
          onChange={(e) => patch({ deviceStyle: e.target.value })}
        >
          <option value="decora">Decora (flat rocker)</option>
          <option value="standard">Standard (toggle)</option>
        </select>
      </label>
      <label className="field">
        <span>Cover plate</span>
        <input
          type="checkbox"
          checked={p.plate !== false}
          data-testid="wallbox-plate"
          onChange={(e) => patch({ plate: e.target.checked })}
        />
      </label>
      <SwitchLinks assembly={assembly} doc={doc} />
      <button
        type="button"
        data-testid="wallbox-snap"
        onClick={() => {
          const o = beside(p.item ?? BOXES[0]!.id);
          if (o === null) app.notify('info', 'There is no stud near this box');
          else patch({ offset: o.offset, studSide: o.studSide });
        }}
      >
        Move beside the nearest stud
      </button>
    </section>
  );
}
