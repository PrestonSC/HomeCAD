import { useMemo, useState } from 'react';
import type { CatalogItem } from '@homecad/core';
import { resolverForProject } from '@homecad/catalog';
import {
  CUSTOM_CATEGORIES,
  LOOKS,
  buildCustomItem,
  formFrom,
  type CustomItemForm,
} from '../app/custom-item';
import { showLength } from '../panels/fields';
import { useApp, useAppState } from '../app/app-context';
import { Dialog } from './Dialog';

/** Make an item of your own: a piece of furniture or an appliance of any size, saved in the project and placed like any catalog item. */
export function CustomItemDialog({
  from,
  onClose,
}: {
  readonly from?: CatalogItem | undefined;
  readonly onClose: () => void;
}) {
  const app = useApp();
  const { doc } = useAppState();
  const u = doc.settings;
  const [f, setF] = useState<CustomItemForm>(() =>
    from
      ? formFrom(from, (mm) => showLength(mm, u))
      : {
          name: '',
          category: 'furniture',
          shape: 'box',
          width: showLength(914.4, u),
          depth: showLength(609.6, u),
          height: showLength(762, u),
          color: '#a67c52',
          price: '',
        },
  );
  const [error, setError] = useState<string | null>(null);
  const [keep, setKeep] = useState(true);
  const resolver = useMemo(() => resolverForProject(doc), [doc]);
  const set = <K extends keyof CustomItemForm>(k: K, v: CustomItemForm[K]): void =>
    setF((p) => ({ ...p, [k]: v }));
  const create = (): void => {
    // ids in the built-in catalog count as taken too
    const r = buildCustomItem(f, new Set(resolver.items().map((i) => i.id)), u);
    if (!r.ok) return setError(r.message);
    const res = app.bus.dispatch({ type: 'catalog.addItem', payload: { item: r.item } });
    if (!res.ok) return setError(res.error.message);
    if (keep) void app.saveToLibrary({ ...r.item, source: 'user' });
    app.setActiveCatalogItem(r.item.id);
    app.notify(
      'info',
      `"${r.item.name}" is in the catalog under ${r.item.category}. Use Place part to put it in the model.`,
    );
    onClose();
  };
  return (
    <Dialog
      title={from ? 'Make my own version' : 'New catalog item'}
      onClose={onClose}
      testId="dialog-custom-item"
    >
      <form
        className="custom-item"
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
      >
        <label>
          Name
          <input
            data-testid="custom-name"
            value={f.name}
            autoFocus
            onChange={(e) => set('name', e.target.value)}
            placeholder="Desk, bunk bed, workbench…"
          />
        </label>
        <label>
          Looks like
          <select
            data-testid="custom-look"
            value={f.look ?? ''}
            onChange={(e) => set('look', e.target.value || null)}
          >
            {LOOKS.map((l) => (
              <option key={l.label} value={l.model ?? ''}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <div className="custom-row">
          <label>
            Kind
            <select
              value={f.category}
              onChange={(e) => set('category', e.target.value as CustomItemForm['category'])}
            >
              {CUSTOM_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c === 'misc' ? 'other' : c}
                </option>
              ))}
            </select>
          </label>
          <label>
            Shape
            <select
              value={f.shape}
              onChange={(e) => set('shape', e.target.value as 'box' | 'cylinder')}
            >
              <option value="box">Block</option>
              <option value="cylinder">Round</option>
            </select>
          </label>
          <label>
            Colour
            <input type="color" value={f.color} onChange={(e) => set('color', e.target.value)} />
          </label>
        </div>
        <div className="custom-row">
          <label>
            Width
            <input
              data-testid="custom-width"
              value={f.width}
              onChange={(e) => set('width', e.target.value)}
            />
          </label>
          <label>
            Depth
            <input
              data-testid="custom-depth"
              value={f.depth}
              onChange={(e) => set('depth', e.target.value)}
            />
          </label>
          <label>
            Height
            <input
              data-testid="custom-height"
              value={f.height}
              onChange={(e) => set('height', e.target.value)}
            />
          </label>
        </div>
        <label>
          Price (optional, dollars)
          <input
            value={f.price}
            inputMode="decimal"
            onChange={(e) => set('price', e.target.value)}
          />
        </label>
        <p className="muted small">
          Sizes: a bare number is in {u.unitSystem === 'metric' ? 'millimetres' : 'inches'}; you can
          type 5&apos;, 30&quot;, 90 cm. The item is saved in this project and appears in the
          Material List like any other.
        </p>
        <label className="check">
          <input
            type="checkbox"
            checked={keep}
            onChange={(e) => setKeep(e.target.checked)}
            data-testid="custom-keep"
          />{' '}
          Keep it in my library (every project, this computer)
        </label>
        {error ? (
          <p role="alert" className="error" data-testid="custom-error">
            {error}
          </p>
        ) : null}
        <div className="dialog-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" data-testid="custom-create">
            Add to catalog
          </button>
        </div>
      </form>
    </Dialog>
  );
}
