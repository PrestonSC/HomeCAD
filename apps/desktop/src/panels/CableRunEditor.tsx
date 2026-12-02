import {
  BREAKER_BRANDS,
  BREAKER_BRAND_NAMES,
  WIRE,
  cableFacts,
  gaugeFor,
} from '@homecad/assemblies';
import type { Assembly } from '@homecad/core';
import type { AppController } from '../app/app-controller';

const CABLES = [
  'electrical.wire.nm-b-14-2',
  'electrical.wire.nm-b-14-3',
  'electrical.wire.nm-b-12-2',
  'electrical.wire.nm-b-12-3',
  'electrical.wire.nm-b-10-2',
  'electrical.wire.nm-b-10-3',
  'electrical.wire.nm-b-8-3',
  'electrical.wire.nm-b-6-3',
];
const BREAKERS = [15, 20, 30, 40, 50];

/**
 * A power cable: which cable (with its jacket colour and what it may carry) and the breaker it is on. The jacket colour is the code every
 * maker uses (14 AWG white, 12 yellow, 10 orange, 8 and 6 black), so a cable that cannot carry the breaker is easy to spot on the wall.
 */
export function CableRunEditor({
  assembly,
  app,
}: {
  readonly assembly: Assembly;
  readonly app: AppController;
}) {
  const p = assembly.params as {
    cable?: string;
    breakerAmps?: number;
    breaker?: string;
    system?: string;
  };
  if (p.system === 'conduit') return <ConduitEditor assembly={assembly} app={app} />;
  if (p.system !== 'power') return null;
  const cable = p.cable ?? CABLES[2]!;
  const f = cableFacts(cable);
  const breaker = p.breakerAmps ?? 0;
  const patch = (more: Record<string, unknown>): void => {
    const r = app.bus.dispatch({
      type: 'assembly.updateParams',
      payload: { id: assembly.id, patch: more },
    });
    if (!r.ok) app.notify('error', r.error.message);
  };
  const colourOf = (id: string): string => app.catalog().get(id)?.appearance?.color ?? '#cccccc';
  const need = breaker > 0 ? gaugeFor(breaker) : null;
  return (
    <section className="cable-editor" data-testid="cable-editor">
      <h4>Cable and breaker</h4>
      <label className="field">
        <span>Cable</span>
        <select
          value={cable}
          data-testid="cable-item"
          onChange={(e) => patch({ cable: e.target.value })}
        >
          {CABLES.map((id) => {
            const c = cableFacts(id);
            return (
              <option key={id} value={id}>
                {c ? `${c.label}, ${c.amps} A` : id}
              </option>
            );
          })}
        </select>
      </label>
      <p className="cable-chip" data-testid="cable-chip">
        <span
          className="swatch"
          style={{
            display: 'inline-block',
            width: 14,
            height: 14,
            borderRadius: 3,
            marginRight: 6,
            verticalAlign: 'middle',
            background: colourOf(cable),
            border: '1px solid var(--border)',
          }}
        />
        {f ? `${f.gauge} AWG, ${f.jacket} jacket, good for ${f.amps} A` : cable}
      </p>
      <label className="field">
        <span>Breaker (on the cable from the panel)</span>
        <select
          value={String(breaker)}
          data-testid="cable-breaker"
          onChange={(e) => patch({ breakerAmps: Number(e.target.value) })}
        >
          <option value="0">None: this cable carries on a circuit</option>
          {BREAKERS.map((a) => (
            <option key={a} value={a}>
              {a} A
            </option>
          ))}
        </select>
      </label>
      {breaker > 0 && (
        <>
          <label className="field">
            <span>Breaker protection</span>
            <select
              value={p.breaker ?? 'standard'}
              data-testid="cable-breaker-type"
              onChange={(e) => patch({ breaker: e.target.value })}
            >
              <option value="standard">Standard</option>
              <option value="afci">Arc-fault (AFCI): bedrooms and living areas</option>
              <option value="gfci">Ground-fault (GFCI): wet places</option>
            </select>
          </label>
          <label className="field">
            <span>Breaker maker</span>
            <select
              value={(p as { breakerBrand?: string }).breakerBrand ?? 'generic'}
              data-testid="cable-breaker-brand"
              onChange={(e) => patch({ breakerBrand: e.target.value })}
            >
              {BREAKER_BRANDS.map((b) => (
                <option key={b} value={b}>
                  {BREAKER_BRAND_NAMES[b]}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {f && breaker > 0 && f.amps < breaker && (
        <p role="alert" className="error" data-testid="cable-error">
          {f.label} can carry {f.amps} A but the breaker is {breaker} A. Use {need} AWG
          {need && WIRE[need] ? ` (${WIRE[need]!.amps} A)` : ''} or a {f.amps} A breaker.
        </p>
      )}
    </section>
  );
}

/** A conduit run: which conduit (EMT or PVC, and the trade size), from the conduit the catalog has. */
function ConduitEditor({
  assembly,
  app,
}: {
  readonly assembly: Assembly;
  readonly app: AppController;
}) {
  const cable = String((assembly.params as { cable?: string }).cable ?? '');
  const options = app
    .catalog()
    .search('', { tag: 'conduit' }, 100)
    .filter((i) => i.kind === 'linear');
  return (
    <section className="cable-editor" data-testid="conduit-editor">
      <h4>Conduit</h4>
      <label className="field">
        <span>Conduit</span>
        <select
          value={cable}
          data-testid="conduit-item"
          onChange={(e) => {
            const r = app.bus.dispatch({
              type: 'assembly.updateParams',
              payload: { id: assembly.id, patch: { cable: e.target.value } },
            });
            if (!r.ok) app.notify('error', r.error.message);
          }}
        >
          {options.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">
        EMT is metal and goes on straps with couplings and connectors; PVC is glued, with elbows at
        the bends.
      </p>
    </section>
  );
}
