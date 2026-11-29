import { useApp, useBom } from '../app/app-context';
import { exportCutList } from './bom-export';
import { BarDiagram, SheetDiagram } from './CutDiagram';
import { ScopeBar } from './ScopeBar';

const mm = (n: number): string => `${Math.round(n)} mm`;

/** How to cut it: each board and sheet to buy, with its cuts laid out and labelled. */
export function CutListPanel() {
  const app = useApp();
  const { state } = useBom();
  const built = state.built;
  return (
    <div className="panel-body bom" data-testid="panel-cutlist" data-status={state.status}>
      <ScopeBar />
      <div className="bom-bar">
        <span className="spacer" />
        <button
          type="button"
          data-testid="cut-export-csv"
          disabled={!built}
          onClick={() => built && void exportCutList(app, built, 'csv')}
        >
          CSV
        </button>
      </div>
      {!built ? (
        <p className="muted">Building the list…</p>
      ) : built.cuts.length === 0 && built.sheets.length === 0 ? (
        <p className="muted" data-testid="cut-empty">
          Nothing to cut in this scope.
        </p>
      ) : (
        <>
          {built.cuts.map((c) => (
            <section key={c.catalogItemId} data-testid="cut-item" data-item={c.catalogItemId}>
              <h4>
                {c.name} <span className="muted">· {c.plan.stock.length} boards</span>
              </h4>
              {c.plan.stock.map((s, i) => (
                <figure key={i}>
                  <figcaption>
                    #{i + 1} · {mm(s.length)} · cuts{' '}
                    {s.cuts.map((x) => `${x.label ?? x.id} ${mm(x.length)}`).join(', ')} · leftover{' '}
                    {mm(s.offcut)}
                  </figcaption>
                  <BarDiagram stock={s} title={`${c.name} board ${i + 1}`} testId="cut-bar" />
                </figure>
              ))}
              {c.plan.unplaceable.length > 0 && (
                <p role="alert" className="muted">
                  Too long for any stock:{' '}
                  {c.plan.unplaceable.map((u) => `${u.label ?? u.id} ${mm(u.length)}`).join(', ')}
                </p>
              )}
            </section>
          ))}
          {built.sheets.map((c) => (
            <section key={c.catalogItemId} data-testid="sheet-item" data-item={c.catalogItemId}>
              <h4>
                {c.name} <span className="muted">· {c.plan.sheets.length} sheets</span>
              </h4>
              {c.plan.sheets.map((s, i) => (
                <figure key={i}>
                  <figcaption>
                    #{i + 1} · {mm(s.width)} × {mm(s.length)} · {Math.round(s.utilization * 100)}%
                    used
                  </figcaption>
                  <SheetDiagram sheet={s} title={`${c.name} sheet ${i + 1}`} testId="cut-sheet" />
                </figure>
              ))}
              {c.plan.unplaceable.length > 0 && (
                <p role="alert" className="muted">
                  Does not fit any sheet:{' '}
                  {c.plan.unplaceable.map((u) => u.label ?? u.id).join(', ')}
                </p>
              )}
            </section>
          ))}
        </>
      )}
    </div>
  );
}
