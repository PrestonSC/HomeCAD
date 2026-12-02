import { resolverForProject } from '@homecad/catalog';
import type { CatalogItem } from '@homecad/core';
import { useEffect, useMemo, useState } from 'react';
import { useApp, useAppState } from '../app/app-context';
import { priceSourceText } from '../app/price-csv';
import { libraryCatalog } from '../app/user-library';
import { CustomItemDialog } from '../dialogs/CustomItemDialog';
import { ItemPreview } from './ItemPreview';
import { usePlatform } from '../platform/context';
import {
  browse,
  type Job,
  FAVORITES_FILE,
  formatPrice,
  parseFavorites,
  parsePriceInput,
  serializeFavorites,
  toggleFavorite,
} from './catalog-model';

/** The catalog: search, narrow by category, star favourites, see an item's details, and set this project's own price for it. */
export function CatalogPanel() {
  const app = useApp();
  const platform = usePlatform();
  const { doc, activeCatalogItemId, library } = useAppState();
  // the person's own library sits between the project's items and the built-in ones
  const resolver = useMemo(
    () => resolverForProject(doc, { user: library.length ? [libraryCatalog(library)] : [] }),
    [doc, library],
  );

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CatalogItem['category'] | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState<ReadonlySet<string>>(new Set());
  const [detailId, setDetailId] = useState<string | null>(null);
  const [custom, setCustom] = useState<{ from?: CatalogItem } | null>(null);

  useEffect(() => {
    let cancelled = false;
    platform
      .readAppFile(FAVORITES_FILE)
      .then((b) => (b ? new TextDecoder().decode(b) : null))
      .catch(() => null)
      .then((t) => !cancelled && setFavorites(parseFavorites(t)));
    return () => {
      cancelled = true;
    };
  }, [platform]);

  const star = (id: string): void => {
    const next = toggleFavorite(favorites, id);
    setFavorites(next);
    void platform
      .writeAppFile(FAVORITES_FILE, new TextEncoder().encode(serializeFavorites(next)))
      .catch(() => undefined);
  };

  const result = useMemo(
    () => browse(resolver, { query, category, job, favoritesOnly, favorites }),
    [resolver, query, category, job, favoritesOnly, favorites],
  );
  const detail = detailId ? resolver.get(detailId) : undefined;

  return (
    <div className="panel-body catalog" data-testid="panel-catalog">
      <input
        type="search"
        aria-label="Search the catalog"
        placeholder="Search: 2x4, plywood, brick…"
        value={query}
        data-testid="catalog-search"
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="catalog-filters">
        <select
          aria-label="Job"
          title="What you are working on"
          value={job ?? ''}
          data-testid="catalog-job"
          onChange={(e) => {
            setJob((e.target.value || null) as Job | null);
            setCategory(null);
          }}
        >
          <option value="">Any job</option>
          {result.jobs.map((j) => (
            <option key={j.job} value={j.job}>
              {j.job} ({j.count})
            </option>
          ))}
        </select>
        <select
          aria-label="Category"
          value={category ?? ''}
          data-testid="catalog-category"
          onChange={(e) => setCategory((e.target.value || null) as CatalogItem['category'] | null)}
        >
          <option value="">
            All categories ({result.categories.reduce((s, c) => s + c.count, 0)})
          </option>
          {result.categories.map((c) => (
            <option key={c.category} value={c.category}>
              {c.category} ({c.count})
            </option>
          ))}
        </select>
        <label>
          <input
            type="checkbox"
            checked={favoritesOnly}
            data-testid="catalog-favorites-only"
            onChange={(e) => setFavoritesOnly(e.target.checked)}
          />{' '}
          ★ only
        </label>
      </div>
      <p className="muted" data-testid="catalog-count">
        {result.total === 0
          ? 'No items match.'
          : result.total > result.items.length
            ? `Showing ${result.items.length} of ${result.total}`
            : `${result.total} item${result.total === 1 ? '' : 's'}`}
      </p>
      <ul className="catalog-list" aria-label="Catalog items">
        {result.items.map((item) => (
          <li key={item.id} data-active={item.id === activeCatalogItemId ? 'true' : undefined}>
            <button
              type="button"
              className="catalog-star"
              aria-pressed={favorites.has(item.id)}
              aria-label={`${favorites.has(item.id) ? 'Remove' : 'Add'} ${item.name} ${favorites.has(item.id) ? 'from' : 'to'} favorites`}
              onClick={() => star(item.id)}
            >
              {favorites.has(item.id) ? '★' : '☆'}
            </button>
            <button
              type="button"
              className="catalog-item"
              data-testid={`catalog-item-${item.id}`}
              aria-current={item.id === detailId ? 'true' : undefined}
              onClick={() => {
                // choosing an item shows it and makes it the one the Place tool puts down
                setDetailId(item.id);
                app.setActiveCatalogItem(item.id);
              }}
            >
              <span className="catalog-item-name">{item.name}</span>
              <span className="catalog-item-meta">
                <span className="chip">{item.category}</span>
                <span className="muted">
                  {formatPrice(resolver.price(item.id, item.variants[0]?.id ?? ''))}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {detail ? (
        <ItemDetail
          item={detail}
          inLibrary={library.some((i) => i.id === detail.id)}
          onCopy={() => setCustom({ from: detail })}
        />
      ) : null}
      <details className="catalog-more" data-testid="catalog-more">
        <summary>My items, library and prices</summary>
        <button
          type="button"
          className="catalog-new"
          data-testid="catalog-new-item"
          onClick={() => setCustom({})}
          title="Make a piece of furniture or an appliance of your own size"
        >
          + New item…
        </button>
        <div className="catalog-library">
          <button
            type="button"
            data-testid="library-export"
            disabled={library.length === 0}
            onClick={() => void app.exportLibrary()}
            title="Save your library as a file you can keep or open on another computer"
          >
            Export library…
          </button>
          <label className="button-like">
            Import library…
            <input
              type="file"
              accept=".json,application/json"
              data-testid="library-import"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void f.arrayBuffer().then((b) => void app.importLibrary(new Uint8Array(b)));
              }}
            />
          </label>
        </div>
        <details className="catalog-prices" data-testid="catalog-prices">
          <summary>Where the prices come from</summary>
          <p>
            The prices in the built-in catalog are <strong>placeholder estimates</strong> (the month
            is shown beside each), not live store prices, and they do not update by themselves.
            Prices change often, so check them before you buy.
          </p>
          <p>
            To use your own: type a price in the <em>This project</em> column of an item, or export
            every price as a spreadsheet, change what moved, and import it back. Your prices are
            saved in the project and used in the Material List.
          </p>
          <div className="catalog-library">
            <button
              type="button"
              data-testid="prices-export"
              onClick={() => void app.exportPrices()}
            >
              Export prices…
            </button>
            <label className="button-like">
              Import prices…
              <input
                type="file"
                accept=".csv,text/csv"
                data-testid="prices-import"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void f.arrayBuffer().then((b) => app.importPrices(new Uint8Array(b)));
                }}
              />
            </label>
          </div>
        </details>
      </details>
      {custom ? <CustomItemDialog from={custom.from} onClose={() => setCustom(null)} /> : null}
    </div>
  );
}

function ItemDetail({
  item,
  inLibrary,
  onCopy,
}: {
  readonly item: CatalogItem;
  readonly inLibrary: boolean;
  readonly onCopy: () => void;
}) {
  const app = useApp();
  const { doc, activeCatalogItemId } = useAppState();
  const resolver = useMemo(() => resolverForProject(doc), [doc]);
  const active = activeCatalogItemId === item.id;
  return (
    <section
      className="catalog-detail"
      data-testid="catalog-detail"
      aria-label={`${item.name} details`}
    >
      <ItemPreview item={item} lookup={(id) => resolver.get(id)} />
      <h3>{item.name}</h3>
      <dl className="facts">
        <dt>Id</dt>
        <dd>{item.id}</dd>
        <dt>Category</dt>
        <dd>
          {item.category} · {item.kind}
        </dd>
        {item.nominal ? (
          <>
            <dt>Nominal</dt>
            <dd>{item.nominal}</dd>
          </>
        ) : null}
        {item.spec?.species ? (
          <>
            <dt>Species</dt>
            <dd>{item.spec.species}</dd>
          </>
        ) : null}
        {item.appearance ? (
          <>
            <dt>Colour</dt>
            <dd>
              <span className="swatch" style={{ background: item.appearance.color }} />{' '}
              {item.appearance.color}
            </dd>
          </>
        ) : null}
      </dl>
      <button
        type="button"
        className={active ? '' : 'primary'}
        data-testid="catalog-use"
        aria-pressed={active}
        onClick={() => app.setActiveCatalogItem(active ? null : item.id)}
      >
        {active ? '✓ Will be placed' : 'Use for placing'}
      </button>
      {item.kind === 'unit' && item.unit?.shape !== 'fastener' ? (
        <button type="button" data-testid="catalog-copy" onClick={onCopy}>
          Make my own version…
        </button>
      ) : null}
      {item.source === 'project' || item.source === 'user' ? (
        inLibrary ? (
          <button
            type="button"
            data-testid="library-remove"
            onClick={() => void app.removeFromLibrary(item.id)}
          >
            Remove from my library
          </button>
        ) : (
          <button
            type="button"
            data-testid="library-save"
            title="Keep this item for every project, on this computer"
            onClick={() => void app.saveToLibrary(item)}
          >
            Save to my library
          </button>
        )
      ) : null}
      {item.source === 'project' ? (
        <button
          type="button"
          data-testid="catalog-remove"
          onClick={() => {
            const r = app.bus.dispatch({
              type: 'catalog.removeItem',
              payload: { catalogItemId: item.id },
            });
            if (!r.ok) app.notify('error', r.error.message);
          }}
        >
          Remove from this project
        </button>
      ) : null}
      <table className="variants">
        <thead>
          <tr>
            <th>Variant</th>
            <th>Price</th>
            <th>This project</th>
          </tr>
        </thead>
        <tbody>
          {item.variants.map((v) => (
            <VariantRow
              key={v.id}
              itemId={item.id}
              variantId={v.id}
              label={v.label}
              catalogPrice={v.price}
              effective={resolver.price(item.id, v.id)}
            />
          ))}
        </tbody>
      </table>
    </section>
  );
}

function VariantRow({
  itemId,
  variantId,
  label,
  catalogPrice,
  effective,
}: {
  readonly itemId: string;
  readonly variantId: string;
  readonly label: string;
  readonly catalogPrice: CatalogItem['variants'][number]['price'];
  readonly effective: CatalogItem['variants'][number]['price'];
}) {
  const app = useApp();
  const overridden = effective !== catalogPrice;
  const [text, setText] = useState(overridden ? String(effective?.amount ?? '') : '');
  const [error, setError] = useState(false);
  useEffect(() => {
    setText(overridden ? String(effective?.amount ?? '') : '');
    setError(false);
  }, [overridden, effective?.amount]);
  const commit = (): void => {
    if (text.trim() === '') {
      if (overridden)
        app.bus.dispatch({
          type: 'catalog.clearPrice',
          payload: { catalogItemId: itemId, variantId },
        });
      setError(false);
      return;
    }
    const amount = parsePriceInput(text);
    if (amount === null) return setError(true);
    setError(false);
    if (overridden && amount === effective?.amount) return;
    app.bus.dispatch({
      type: 'catalog.setPrice',
      payload: {
        catalogItemId: itemId,
        variantId,
        price: { amount, currency: catalogPrice?.currency ?? effective?.currency ?? 'USD' },
      },
    });
  };
  return (
    <tr data-testid={`variant-${variantId}`}>
      <td>{label}</td>
      <td>
        {formatPrice(catalogPrice)}
        <div className="muted price-source" data-testid={`price-source-${variantId}`}>
          {priceSourceText(
            overridden ? { ...catalogPrice, source: 'project' } : catalogPrice,
            overridden,
          )}
        </div>
      </td>
      <td>
        <input
          aria-label={`Project price for ${label}`}
          aria-invalid={error}
          inputMode="decimal"
          placeholder={overridden ? '' : 'catalog'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            e.stopPropagation();
          }}
        />
      </td>
    </tr>
  );
}
