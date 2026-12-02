import { resolverForProject } from '@homecad/catalog';
import type { MaterialLine } from '@homecad/bom';
import type { SelectionItem } from '@homecad/core';
import { useMemo, useState } from 'react';
import { useApp, useAppState, useBom } from '../app/app-context';
import { exportMaterialList } from './bom-export';
import { arrangeLines, money, type GroupBy, type SortKey } from './material-model';
import { usePhoneStatus } from '../app/cloud';
import { PublishDialog } from '../dialogs/PublishDialog';
import { usePhoneSync } from '../app/phone-sync-wiring';
import { ScopeBar } from './ScopeBar';

const COLUMNS: ReadonlyArray<{ key: SortKey; label: string }> = [
  { key: 'name', label: 'Item' },
  { key: 'quantity', label: 'Buy' },
  { key: 'price', label: 'Each' },
  { key: 'total', label: 'Total' },
];

/** What to buy: every line with its quantity, waste and price; click a line to see what uses it and to select those parts. */
export function MaterialListPanel() {
  const app = useApp();
  const { doc } = useAppState();
  const { bom, state } = useBom();
  const resolver = useMemo(() => resolverForProject(doc), [doc]);
  const [text, setText] = useState('');
  const [sort, setSort] = useState<SortKey>('name');
  const [dir, setDir] = useState<'asc' | 'desc'>('asc');
  const [open, setOpen] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const published = doc.sync.publishedLists[state.scope.id];
  const phone = usePhoneStatus(published?.remoteListId);
  const list = state.built?.list;
  const groupBy = state.scope.groupBy as GroupBy;
  const groups = useMemo(
    () => (list ? arrangeLines(list.lines, { text, sort, dir, groupBy }) : []),
    [list, text, sort, dir, groupBy],
  );
  const pinned = bom.getPinned();
  const overrides = bom.getWasteOverrides();

  const sortBy = (key: SortKey): void => {
    if (key === sort) setDir(dir === 'asc' ? 'desc' : 'asc');
    else {
      setSort(key);
      setDir('asc');
    }
  };

  const selectUsers = (line: MaterialLine): void => {
    const items: SelectionItem[] = [];
    const seen = new Set<string>();
    for (const id of line.partIds) if (doc.parts[id]) items.push({ kind: 'part', id });
    for (const u of line.usage)
      if (u.assemblyId && !seen.has(u.assemblyId)) {
        seen.add(u.assemblyId);
        items.push({ kind: 'assembly', id: u.assemblyId });
      }
    app.selection.select(items, 'replace');
  };

  const sign = (k: SortKey): string => (k === sort ? (dir === 'asc' ? ' ▲' : ' ▼') : '');

  return (
    <div className="panel-body bom" data-testid="panel-materials" data-status={state.status}>
      <ScopeBar />
      <p className="muted bom-prices-note" data-testid="bom-prices-note">
        Prices are{' '}
        {(doc.catalog.priceOverrides?.length ?? 0) > 0
          ? `${doc.catalog.priceOverrides!.length} of your own and the rest `
          : ''}
        placeholder estimates, not live store prices: check them before buying. Set your own in the
        Catalog tab (“Where the prices come from”).
      </p>
      {list && list.lines.length > 0 && (
        <p className="bom-headline" data-testid="bom-headline">
          <strong>{money(list.total, list.currency)}</strong> estimated for {list.lines.length}{' '}
          {list.lines.length === 1 ? 'line' : 'lines'} (before tax)
        </p>
      )}
      <div className="bom-bar">
        <input
          type="search"
          aria-label="Filter lines"
          placeholder="Filter…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <span className="spacer" />
        <button
          type="button"
          data-testid="bom-export-csv"
          disabled={!state.built}
          onClick={() => state.built && void exportMaterialList(app, state.built, doc.name, 'csv')}
        >
          CSV
        </button>
        <button
          type="button"
          data-testid="bom-export-json"
          disabled={!state.built}
          onClick={() => state.built && void exportMaterialList(app, state.built, doc.name, 'json')}
        >
          JSON
        </button>
        <button
          type="button"
          data-testid="bom-publish"
          disabled={!state.built}
          onClick={() => setPublishing(true)}
        >
          Send to phone
        </button>
        <button
          type="button"
          data-testid="bom-export-pdf"
          disabled={!state.built}
          onClick={() => state.built && void exportMaterialList(app, state.built, doc.name, 'pdf')}
        >
          PDF
        </button>
      </div>
      <PhoneAuto />
      {published && (
        <p className="muted" data-testid="phone-status">
          On your phone as version {published.revision}
          {phone.byLine.size > 0 &&
            ` · ${[...phone.byLine.values()].filter((p) => p.status === 'done' || p.status === 'extra').length} of ${[...phone.byLine.values()].filter((p) => p.status !== 'removed' && p.origin === 'desktop').length} lines bought`}
          {phone.error && ` · ${phone.error}`}{' '}
          <button type="button" className="link" onClick={phone.refresh}>
            Refresh
          </button>
        </p>
      )}
      {publishing && state.built && (
        <PublishDialog
          built={state.built}
          scopeKey={state.scope.id}
          scopeName={state.scope.name}
          onClose={() => setPublishing(false)}
        />
      )}
      {state.status === 'error' && (
        <p className="muted" role="alert">
          Could not build the list: {state.error}
        </p>
      )}
      {!list ? (
        <p className="muted">Building the list…</p>
      ) : list.lines.length === 0 ? (
        <p className="muted" data-testid="bom-empty">
          Nothing to buy in this scope. Draw or place something and its parts, fasteners and
          finishes are counted here.
        </p>
      ) : (
        <table className="bom-table" data-testid="bom-table">
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.key} scope="col">
                  <button type="button" className="link" onClick={() => sortBy(c.key)}>
                    {c.label}
                    {sign(c.key)}
                  </button>
                </th>
              ))}
              <th scope="col">Waste</th>
              <th scope="col">Variant</th>
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.key} data-group={g.key}>
              <tr className="bom-group">
                <th colSpan={3} scope="rowgroup">
                  {g.key}
                </th>
                <td>{money(g.total, list.currency)}</td>
                <td colSpan={2} />
              </tr>
              {g.lines.map((l) => {
                const item = resolver.get(l.catalogItemId);
                const isOpen = open === l.lineKey;
                return [
                  <tr key={l.lineKey} data-line={l.lineKey} data-open={isOpen}>
                    <td>
                      <button
                        type="button"
                        className="link"
                        aria-expanded={isOpen}
                        onClick={() => setOpen(isOpen ? null : l.lineKey)}
                      >
                        {l.name}
                      </button>
                    </td>
                    <td data-testid="bom-qty">
                      {l.quantity} <span className="muted">{l.purchaseUnit}</span>
                      {phone.byLine.get(l.lineKey) &&
                        phone.byLine.get(l.lineKey)!.purchasedQty > 0 && (
                          <span className="muted" data-testid="bom-bought">
                            {' '}
                            · bought {phone.byLine.get(l.lineKey)!.purchasedQty}
                          </span>
                        )}
                    </td>
                    <td>{l.unitPrice === undefined ? '—' : money(l.unitPrice, list.currency)}</td>
                    <td>{l.extPrice === undefined ? '—' : money(l.extPrice, list.currency)}</td>
                    <td>
                      <input
                        type="number"
                        className="num"
                        min={0}
                        max={100}
                        step={1}
                        aria-label={`Waste % for ${l.name}`}
                        data-testid="bom-waste"
                        defaultValue={Math.round(l.waste * 1000) / 10}
                        key={`${l.lineKey}:${l.waste}`}
                        data-overridden={overrides[l.lineKey] !== undefined}
                        onBlur={(e) => {
                          const v = e.currentTarget.value.trim();
                          const n = Number(v);
                          if (v === '') bom.setWaste(l.lineKey, undefined);
                          else if (
                            Number.isFinite(n) &&
                            n >= 0 &&
                            Math.round(l.waste * 1000) / 10 !== n
                          )
                            bom.setWaste(l.lineKey, n / 100);
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                      />
                    </td>
                    <td>
                      {item && item.variants.length > 1 ? (
                        <select
                          aria-label={`Variant for ${l.name}`}
                          data-testid="bom-pin"
                          value={pinned[l.catalogItemId] ?? ''}
                          onChange={(e) => bom.pin(l.catalogItemId, e.target.value || undefined)}
                        >
                          <option value="">Best price ({l.variantLabel})</option>
                          {item.variants.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        l.variantLabel
                      )}
                    </td>
                  </tr>,
                  isOpen && (
                    <tr key={`${l.lineKey}:use`} className="bom-usage" data-testid="bom-usage">
                      <td colSpan={6}>
                        <span className="muted">Needed {l.netQuantity} · used in </span>
                        {l.usage.map((u, i) => (
                          <span key={`${u.assemblyId ?? 'loose'}:${i}`}>
                            {i > 0 && ', '}
                            {u.assemblyName ?? 'loose parts'} ×{u.count}
                          </span>
                        ))}{' '}
                        <button
                          type="button"
                          data-testid="bom-select-parts"
                          onClick={() => selectUsers(l)}
                        >
                          Select these parts
                        </button>
                      </td>
                    </tr>
                  ),
                ];
              })}
            </tbody>
          ))}
          <tfoot>
            <tr>
              <th colSpan={3} scope="row">
                Total
              </th>
              <td data-testid="bom-total">{money(list.total, list.currency)}</td>
              <td colSpan={2} className="muted">
                {list.unpricedLines > 0 ? `${list.unpricedLines} without a price` : ''}
              </td>
            </tr>
            {list.tax !== undefined && list.totalWithTax !== undefined && (
              <tr>
                <th colSpan={3} scope="row">
                  With tax
                </th>
                <td>{money(list.totalWithTax, list.currency)}</td>
                <td colSpan={2} />
              </tr>
            )}
          </tfoot>
        </table>
      )}
      {state.built && state.built.demolition.length > 0 && (
        <details>
          <summary>Haul away ({state.built.demolition.reduce((s, d) => s + d.count, 0)})</summary>
          <ul>
            {state.built.demolition.map((d) => (
              <li key={d.catalogItemId}>
                {d.name} × {d.count}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="muted bom-foot" data-testid="bom-foot">
        {state.status === 'working' ? 'Updating…' : `Built in ${state.ms} ms`}
        {list && list.warnings.length > 0 ? ` · ${list.warnings.length} notes` : ''}
      </p>
    </div>
  );
}

/** The automatic sync: on by default once the computer is signed in, with what it is doing in words. */
function PhoneAuto() {
  const { state, sync } = usePhoneSync();
  if (!state || !sync) return null;
  const on = state.status !== 'off';
  const words =
    state.status === 'off'
      ? 'Off: use Send to phone when you want a list there.'
      : state.status === 'signed-out'
        ? 'Sign in once with Send to phone, and every list will follow on its own.'
        : state.status === 'syncing'
          ? 'Sending…'
          : state.status === 'error'
            ? `Could not send (will try again): ${state.message}`
            : state.lastAt
              ? `Up to date (sent ${new Date(state.lastAt).toLocaleTimeString()}).`
              : 'Waiting for changes.';
  return (
    <p className="muted phone-auto" data-testid="phone-auto">
      <label>
        <input
          type="checkbox"
          checked={on}
          data-testid="phone-auto-toggle"
          onChange={(e) => sync.setEnabled(e.target.checked)}
        />{' '}
        Keep my phone up to date automatically
      </label>
      <br />
      <span data-testid="phone-auto-status">{words}</span>
    </p>
  );
}
