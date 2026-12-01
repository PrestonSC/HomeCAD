import { useApp, useBom } from '../app/app-context';
import { exportCutList } from './bom-export';
import { BarDiagram, SheetDiagram } from './CutDiagram';
import { cutSummary, rangeText, sheetPatterns, stockPatterns } from './cut-groups';
import { ScopeBar } from './ScopeBar';

const mm = (n: number): string => `${Math.round(n)} mm`;

/** How to cut it: each board and sheet to buy, with its cuts laid out and labelled. */
export function CutListPanel() {
  const app = useApp();
  const { state } = useBom();
  const built = state.built;
  return (
    <div className="panel-body bom" data-testid="panel-cutlist" data-status={state.status}>
      <ScopeBar>
        <button
          type="button"
          data-testid="cut-export-csv"
          disabled={!built}
          onClick={() => built && void exportCutList(app, built, 'csv')}
        >
          CSV
        </button>
      </ScopeBar>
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
                {c.name}{' '}
                <span className="muted">
                  · {c.plan.stock.length} boards in {stockPatterns(c.plan.stock).length} cutting{' '}
                  {stockPatterns(c.plan.stock).length === 1 ? 'pattern' : 'patterns'}
                </span>
              </h4>
              {stockPatterns(c.plan.stock).map(({ piece: s, count, numbers }) => (
                <figure key={numbers[0]} data-testid="cut-pattern" data-count={count}>
                  <figcaption>
                    {count > 1 ? (
                      <strong className="pattern-count">×{count}</strong>
                    ) : (
                      <strong>#{numbers[0]}</strong>
                    )}{' '}
                    {mm(s.length)} board · cuts{' '}
                    {count > 1
                      ? cutSummary(s.cuts)
                      : s.cuts.map((x) => `${x.label ?? x.id} ${mm(x.length)}`).join(', ')}{' '}
                    · leftover {mm(s.offcut)}
                    {count > 1 ? (
                      <span className="muted"> · boards {rangeText(numbers)}</span>
                    ) : null}
                  </figcaption>
                  <BarDiagram stock={s} title={`${c.name} board ${numbers[0]}`} testId="cut-bar" />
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
                {c.name}{' '}
                <span className="muted">
                  · {c.plan.sheets.length} sheets in {sheetPatterns(c.plan.sheets).length}{' '}
                  {sheetPatterns(c.plan.sheets).length === 1 ? 'layout' : 'layouts'}
                </span>
              </h4>
              {sheetPatterns(c.plan.sheets).map(({ piece: s, count, numbers }) => (
                <figure key={numbers[0]} data-testid="sheet-pattern" data-count={count}>
                  <figcaption>
                    {count > 1 ? (
                      <strong className="pattern-count">×{count}</strong>
                    ) : (
                      <strong>#{numbers[0]}</strong>
                    )}{' '}
                    {mm(s.width)} × {mm(s.length)} · {Math.round(s.utilization * 100)}% used
                    {count > 1 ? (
                      <span className="muted"> · sheets {rangeText(numbers)}</span>
                    ) : null}
                  </figcaption>
                  <SheetDiagram
                    sheet={s}
                    title={`${c.name} sheet ${numbers[0]}`}
                    testId="cut-sheet"
                  />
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
