import { useApp, useAppState, useBom } from '../app/app-context';
import { exportCutList } from './bom-export';
import { BarDiagram, SheetDiagram } from './CutDiagram';
import { cutSummary, rangeText, sheetPatterns, stockPatterns } from './cut-groups';
import { showLength } from './fields';
import { ScopeBar } from './ScopeBar';

/** How to cut it: each board and sheet to buy, with its cuts laid out and labelled, in the project's units (inches and feet unless it is metric). */
export function CutListPanel() {
  const app = useApp();
  const { doc } = useAppState();
  const { state } = useBom();
  const built = state.built;
  const len = (n: number): string => showLength(n, doc.settings);
  return (
    <div className="panel-body bom cutlist" data-testid="panel-cutlist" data-status={state.status}>
      <ScopeBar>
        <button
          type="button"
          data-testid="cut-export-csv"
          disabled={!built}
          onClick={() => built && void exportCutList(app, built, 'csv', undefined, len)}
        >
          CSV
        </button>
      </ScopeBar>
      {!built ? (
        <p className="muted">Building the list…</p>
      ) : built.cuts.length === 0 && built.sheets.length === 0 ? (
        <p className="muted" data-testid="cut-empty">
          Nothing to cut in this scope. Boards and sheets you draw or place show up here, planned
          onto stock lengths.
        </p>
      ) : (
        <>
          <p className="bom-headline" data-testid="cut-headline">
            <strong>{built.cuts.reduce((n, c) => n + c.plan.stock.length, 0)} boards to cut</strong>{' '}
            from {built.cuts.length} {built.cuts.length === 1 ? 'kind' : 'kinds'} of stock
            {built.sheets.length > 0
              ? `, and ${built.sheets.length} ${built.sheets.length === 1 ? 'sheet item' : 'sheet items'} to lay out`
              : ''}
          </p>
          {built.cuts.map((c) => {
            const patterns = stockPatterns(c.plan.stock);
            return (
              <section
                key={c.catalogItemId}
                className="cut-item"
                data-testid="cut-item"
                data-item={c.catalogItemId}
              >
                <h4>
                  {c.name}
                  <span className="muted cut-item-count">
                    {c.plan.stock.length} {c.plan.stock.length === 1 ? 'board' : 'boards'}
                    {patterns.length > 1 ? ` · ${patterns.length} cutting patterns` : ''}
                  </span>
                </h4>
                {patterns.map(({ piece: s, count, numbers }) => (
                  <figure
                    key={numbers[0]}
                    className="cut-card"
                    data-testid="cut-pattern"
                    data-count={count}
                  >
                    <div className="cut-card-head">
                      <span className="cut-count">
                        {count > 1 ? `×${count}` : `#${numbers[0]}`}
                      </span>
                      <span className="cut-stock">{len(s.length)} board</span>
                      <span className="cut-left muted">leftover {len(s.offcut)}</span>
                    </div>
                    <BarDiagram
                      stock={s}
                      title={`${c.name} board ${numbers[0]}`}
                      testId="cut-bar"
                      format={len}
                    />
                    <figcaption>
                      <span className="cut-cuts">
                        Cut{' '}
                        {count > 1
                          ? cutSummary(s.cuts, len)
                          : s.cuts.map((x) => `${x.label ?? x.id} ${len(x.length)}`).join(', ')}
                      </span>
                      {count > 1 ? (
                        <span className="muted"> · boards {rangeText(numbers)}</span>
                      ) : null}
                    </figcaption>
                  </figure>
                ))}
                {c.plan.unplaceable.length > 0 && (
                  <p role="alert" className="cut-warn">
                    Too long for any stock:{' '}
                    {c.plan.unplaceable
                      .map((u) => `${u.label ?? u.id} ${len(u.length)}`)
                      .join(', ')}
                  </p>
                )}
              </section>
            );
          })}
          {built.sheets.map((c) => {
            const layouts = sheetPatterns(c.plan.sheets);
            return (
              <section
                key={c.catalogItemId}
                className="cut-item"
                data-testid="sheet-item"
                data-item={c.catalogItemId}
              >
                <h4>
                  {c.name}
                  <span className="muted cut-item-count">
                    {c.plan.sheets.length} {c.plan.sheets.length === 1 ? 'sheet' : 'sheets'}
                    {layouts.length > 1 ? ` · ${layouts.length} layouts` : ''}
                  </span>
                </h4>
                {layouts.map(({ piece: s, count, numbers }) => (
                  <figure
                    key={numbers[0]}
                    className="cut-card"
                    data-testid="sheet-pattern"
                    data-count={count}
                  >
                    <div className="cut-card-head">
                      <span className="cut-count">
                        {count > 1 ? `×${count}` : `#${numbers[0]}`}
                      </span>
                      <span className="cut-stock">
                        {len(s.width)} × {len(s.length)} sheet
                      </span>
                      <span className="cut-left muted">
                        {Math.round(s.utilization * 100)}% used
                      </span>
                    </div>
                    <SheetDiagram
                      sheet={s}
                      title={`${c.name} sheet ${numbers[0]}`}
                      testId="cut-sheet"
                      format={len}
                    />
                    {count > 1 ? (
                      <figcaption className="muted">sheets {rangeText(numbers)}</figcaption>
                    ) : null}
                  </figure>
                ))}
                {c.plan.unplaceable.length > 0 && (
                  <p role="alert" className="cut-warn">
                    Does not fit any sheet:{' '}
                    {c.plan.unplaceable.map((u) => u.label ?? u.id).join(', ')}
                  </p>
                )}
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
