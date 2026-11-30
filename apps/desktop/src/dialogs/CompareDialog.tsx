import { money as formatMoney } from '../panels/material-model';
import { useMemo } from 'react';
import { useApp, useAppState } from '../app/app-context';
import { compareOptions } from '../app/compare';
import { nowIso } from '../app/project-session';
import { Dialog } from './Dialog';

/** Two options of a set: both seen from the south, and what each would buy, with the change in cost. */
export function CompareDialog({
  setId,
  optionA,
  optionB,
  onClose,
}: {
  readonly setId: string;
  readonly optionA: string;
  readonly optionB: string;
  readonly onClose: () => void;
}) {
  const app = useApp();
  const { doc } = useAppState();
  const result = useMemo(() => {
    try {
      return compareOptions(
        doc,
        app.parts().parts,
        app.catalog(),
        setId,
        optionA,
        optionB,
        nowIso(),
      );
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [app, doc, setId, optionA, optionB]);
  const nameA = doc.options[optionA]?.name ?? 'A';
  const nameB = doc.options[optionB]?.name ?? 'B';

  if ('error' in result)
    return (
      <Dialog title="Compare options" onClose={onClose} testId="dialog-compare">
        <p role="alert" className="error">
          Could not compare: {result.error}
        </p>
      </Dialog>
    );
  const { diff, currency } = result;
  const money = (n: number): string => formatMoney(n, currency);
  return (
    <Dialog title={`${nameA} or ${nameB}`} onClose={onClose} testId="dialog-compare">
      <div className="compare-pictures">
        <figure>
          <div data-testid="compare-a" dangerouslySetInnerHTML={{ __html: result.svgA }} />
          <figcaption>{nameA}</figcaption>
        </figure>
        <figure>
          <div data-testid="compare-b" dangerouslySetInnerHTML={{ __html: result.svgB }} />
          <figcaption>{nameB}</figcaption>
        </figure>
      </div>
      <p data-testid="compare-delta">
        {nameA}: {money(diff.totalA)} · {nameB}: {money(diff.totalB)} ·{' '}
        <strong>
          {diff.delta >= 0 ? '+' : '−'}
          {money(Math.abs(diff.delta))}
        </strong>{' '}
        for {nameB}
        {diff.unpriced > 0 ? ` (${diff.unpriced} lines have no price)` : ''}
      </p>
      <div className="compare-table">
        <table data-testid="compare-table">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">{nameA}</th>
              <th scope="col">{nameB}</th>
              <th scope="col">Change</th>
            </tr>
          </thead>
          <tbody>
            {diff.rows
              .filter((r) => r.kind !== 'same')
              .map((r) => (
                <tr key={r.lineKey} data-kind={r.kind}>
                  <td>
                    {r.name} <span className="muted">{r.variantLabel}</span>
                  </td>
                  <td>{r.quantityA > 0 ? `${r.quantityA} ${r.purchaseUnit}` : '—'}</td>
                  <td>{r.quantityB > 0 ? `${r.quantityB} ${r.purchaseUnit}` : '—'}</td>
                  <td>
                    {r.delta === 0 ? '' : `${r.delta > 0 ? '+' : '−'}${money(Math.abs(r.delta))}`}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <div className="dialog-actions">
        <button type="button" onClick={onClose} data-testid="compare-close">
          Close
        </button>
      </div>
    </Dialog>
  );
}
