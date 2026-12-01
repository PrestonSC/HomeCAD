import { BOX_HEIGHTS } from '@homecad/assemblies';
import type { Assembly, ProjectDocument } from '@homecad/core';
import { invertTransform } from '@homecad/core';
import { worldTransformOf } from '@homecad/assemblies';
import type { AppController } from '../app/app-controller';
import { snapBoxToStud, studExtentsOf } from '../tools/stud-snap';
import { readLength, showLength } from './fields';
import { TextField } from './TextField';

const BOXES = [
  { id: 'electrical.box.new-work-1gang', label: '1-gang box (new work)' },
  { id: 'electrical.box.new-work-2gang', label: '2-gang box (new work)' },
  { id: 'electrical.box.new-work-3gang', label: '3-gang box (new work)' },
  { id: 'electrical.box.new-work-4gang', label: '4-gang box (new work)' },
  { id: 'electrical.box.old-work-1gang', label: '1-gang box (old work)' },
  { id: 'electrical.box.old-work-2gang', label: '2-gang box (old work)' },
  { id: 'electrical.low-voltage.box-ring', label: 'Low-voltage bracket' },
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
  const p = assembly.params as { item?: string; offset?: number; height?: number; side?: string };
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
