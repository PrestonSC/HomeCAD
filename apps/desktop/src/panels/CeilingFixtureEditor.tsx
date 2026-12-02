import { CEILING_KINDS, type CeilingKind } from '@homecad/assemblies';
import { resolverForProject } from '@homecad/catalog';
import type { Assembly, ProjectDocument } from '@homecad/core';
import type { AppController } from '../app/app-controller';
import { SwitchLinks } from './SwitchLinks';

const COLORS = [
  { id: '#f4f4f0', label: 'White' },
  { id: '#c9c7c0', label: 'Brushed nickel' },
  { id: '#5b4636', label: 'Bronze' },
  { id: '#232427', label: 'Black' },
];

/** A light in a ceiling: which kind (with a box, or recessed without one), its colour, and what switches it. */
export function CeilingFixtureEditor({
  assembly,
  doc,
  app,
}: {
  readonly assembly: Assembly;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const p = assembly.params as {
    kind?: CeilingKind;
    color?: string;
    joist?: string;
    item?: string;
  };
  const fans =
    p.kind === 'fan'
      ? resolverForProject(doc)
          .items()
          .filter(
            (i) =>
              i.tags?.includes('ceiling-fan') &&
              i.category === 'electrical' &&
              i.id.startsWith('electrical.fan.ceiling'),
          )
      : [];
  const patch = (more: Record<string, unknown>): void => {
    const r = app.bus.dispatch({
      type: 'assembly.updateParams',
      payload: { id: assembly.id, patch: more },
    });
    if (!r.ok) app.notify('error', r.error.message);
  };
  return (
    <section className="ceiling-editor" data-testid="ceiling-fixture-editor">
      <h4>Ceiling light</h4>
      <label className="field">
        <span>Kind</span>
        <select
          value={p.kind ?? 'recessed'}
          data-testid="ceiling-kind"
          onChange={(e) => patch({ kind: e.target.value })}
        >
          {(Object.keys(CEILING_KINDS) as CeilingKind[]).map((k) => (
            <option key={k} value={k}>
              {CEILING_KINDS[k].label}
            </option>
          ))}
        </select>
      </label>
      {fans.length > 0 && (
        <label className="field">
          <span>Fan</span>
          <select
            value={p.item ?? ''}
            data-testid="ceiling-fan-model"
            onChange={(e) => patch({ item: e.target.value })}
          >
            <option value="">{CEILING_KINDS.fan.label} (52&quot;, five blade, light)</option>
            {fans.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>Colour</span>
        <select
          value={p.color ?? '#f4f4f0'}
          data-testid="ceiling-color"
          onChange={(e) => patch({ color: e.target.value })}
        >
          {COLORS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <p className="muted">
        {CEILING_KINDS[p.kind ?? 'recessed'].box === null
          ? 'A recessed light has no box: it is held to the drywall by its clips.'
          : `The box is fixed beside a joist${p.joist && p.joist !== 'none' ? '' : ' (none was near: it is where you clicked)'}.`}
      </p>
      <SwitchLinks assembly={assembly} doc={doc} />
    </section>
  );
}
