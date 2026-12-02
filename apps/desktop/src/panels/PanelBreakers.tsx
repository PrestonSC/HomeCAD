import { BREAKER_BRANDS, BREAKER_BRAND_NAMES } from '@homecad/assemblies';
import type { Assembly, ProjectDocument } from '@homecad/core';
import type { AppController } from '../app/app-controller';

type Run = { id: string; amps: number; kind: string; brand: string; to: string | null };

/**
 * The breakers of a panel: one for each circuit that leaves it, as many as are needed (they are counted from the cables, so there is
 * nothing to place by hand). Choose the maker once here and every circuit's breaker becomes that maker's (Square D QO or Homeline,
 * Siemens, Eaton BR, GE), with its arc-fault or ground-fault type kept, and the material list counts that item.
 */
export function PanelBreakers({
  assembly,
  doc,
  app,
}: {
  readonly assembly: Assembly;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const runs: Run[] = Object.values(doc.assemblies)
    .filter((a) => a.type === 'cableRun')
    .flatMap((a) => {
      const p = a.params as {
        from?: string | null;
        to?: string | null;
        breakerAmps?: number;
        breaker?: string;
        breakerBrand?: string;
      };
      return p.from === assembly.id && (p.breakerAmps ?? 0) > 0
        ? [
            {
              id: a.id,
              amps: p.breakerAmps ?? 0,
              kind: p.breaker ?? 'standard',
              brand: p.breakerBrand ?? 'generic',
              to: p.to ?? null,
            },
          ]
        : [];
    });
  const brands = new Set(runs.map((r) => r.brand));
  const shown = brands.size === 1 ? [...brands][0]! : runs.length === 0 ? 'generic' : 'mixed';
  const setBrand = (brand: string): void => {
    const r = app.bus.transaction('Breaker maker', (tx) => {
      for (const run of runs)
        tx.dispatch({
          type: 'assembly.updateParams',
          payload: { id: run.id, patch: { breakerBrand: brand } },
        });
    });
    if (!r.ok) app.notify('error', r.error.message);
  };
  const poles = (r: Run): number => (r.amps >= 30 ? 2 : 1);
  const spaces = runs.reduce((n, r) => n + poles(r), 0);
  return (
    <section className="panel-breakers" data-testid="panel-breakers">
      <h4>Breakers</h4>
      <label className="field">
        <span>Maker</span>
        <select
          value={shown}
          data-testid="panel-breaker-brand"
          disabled={runs.length === 0}
          onChange={(e) => setBrand(e.target.value)}
        >
          {shown === 'mixed' ? <option value="mixed">Mixed</option> : null}
          {BREAKER_BRANDS.map((b) => (
            <option key={b} value={b}>
              {BREAKER_BRAND_NAMES[b]}
            </option>
          ))}
        </select>
      </label>
      {runs.length === 0 ? (
        <p className="muted">
          No circuits leave this panel yet. Draw a cable from its Circuits connection, set its
          breaker in the cable's Properties, and the breaker is added here.
        </p>
      ) : (
        <>
          <p className="muted" data-testid="panel-breaker-count">
            {runs.length} breaker{runs.length === 1 ? '' : 's'}, {spaces} space
            {spaces === 1 ? '' : 's'}
          </p>
          <ul className="panel-breaker-list">
            {runs.map((r, i) => (
              <li key={r.id}>
                {i + 1}. {r.amps} A {poles(r) === 2 ? 'two-pole' : 'single-pole'}
                {r.kind === 'afci' ? ', arc-fault' : r.kind === 'gfci' ? ', ground-fault' : ''}
                {r.to ? ` → ${doc.assemblies[r.to]?.name ?? 'a device'}` : ''}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
