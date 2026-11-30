import { useCallback, useEffect, useMemo, useState } from 'react';
import { goTo } from './route';
import { getCloud } from './cloud';
import { deleteAdHoc, fetchItems, setListStatus } from './data';
import { dropLocal, isLocalId, overlay, type Op } from './outbox';
import { queue, usePending } from './queue';
import { loadItems, saveItems } from './storage';
import {
  arrange,
  money,
  progress,
  qtyText,
  statusOf,
  stepQty,
  toggledQty,
  type GroupBy,
  type Item,
} from './model';

const newKey = (): string => crypto.randomUUID();

/** One list: check things off as you buy them, in part if you only got some. */
export function ListDetail({ id }: { readonly id: string }) {
  const [raw, setItems] = useState<Item[] | null>(() => loadItems(id));
  const pending = usePending();
  const items = useMemo(() => (raw ? overlay(raw, pending, id) : null), [raw, pending, id]);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [groupBy, setGroupBy] = useState<GroupBy>('category');
  const [hidePurchased, setHide] = useState(false);
  const [openNotes, setOpenNotes] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const r = await fetchItems(getCloud(), id);
    if (r.ok) {
      setItems(r.value);
      saveItems(id, r.value);
      setError(null);
    } else if (!loadItems(id)) setError(r.message);
  }, [id]);
  // load on arrival, and again each time the queue has been sent
  const waiting = pending.length;
  useEffect(() => {
    if (waiting === 0) void reload();
  }, [reload, waiting]);

  /** Shows a change at once, sends it (or saves it for later), and puts it back if the server says no. */
  const change = async (item: Item, patch: Partial<Item>, op: Op): Promise<void> => {
    setItems((cur) => cur && cur.map((i) => (i.id === item.id ? { ...i, ...patch } : i)));
    const message = await queue.submit(op);
    if (message !== null) {
      setError(message);
      setItems((cur) => cur && cur.map((i) => (i.id === item.id ? item : i)));
    } else setError(null);
  };
  const buy = (item: Item, qty: number): Promise<void> =>
    change(item, { purchasedQty: qty }, { kind: 'purchased', itemId: item.id, qty });
  const saveNote = (item: Item, text: string): Promise<void> =>
    change(
      item,
      { userNotes: text.trim() === '' ? null : text.trim() },
      { kind: 'notes', itemId: item.id, text },
    );
  const remove = async (item: Item): Promise<void> => {
    if (isLocalId(item.id)) return queue.set(dropLocal(queue.pending, item.id));
    const r = await deleteAdHoc(getCloud(), item.id);
    if (r.ok) await reload();
    else setError(r.message);
  };
  const add = async (
    name: string,
    quantity: number,
  ): Promise<{ ok: boolean; message?: string }> => {
    const clean = name.trim();
    if (!clean) return { ok: false, message: 'Give the item a name' };
    if (!(quantity > 0)) return { ok: false, message: 'How many? Enter a number above zero' };
    const message = await queue.submit({
      kind: 'add',
      listId: id,
      key: newKey(),
      name: clean,
      quantity,
    });
    if (message !== null) return { ok: false, message };
    if (queue.pending.length === 0) await reload();
    return { ok: true };
  };

  const view = useMemo(
    () => arrange(items ?? [], { groupBy, search, hidePurchased }),
    [items, groupBy, search, hidePurchased],
  );
  const prog = progress(items ?? []);

  if (items === null || raw === null)
    return (
      <main className="screen">
        <button type="button" className="link" onClick={() => goTo({ name: 'lists' })}>
          ‹ Lists
        </button>
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : (
          <p className="muted">Loading…</p>
        )}
      </main>
    );

  return (
    <main className="screen" data-testid="list-detail">
      <header className="bar">
        <button
          type="button"
          className="link"
          onClick={() => goTo({ name: 'lists' })}
          data-testid="back"
        >
          ‹ Lists
        </button>
        <span data-testid="progress">
          {prog.done} of {prog.total} bought
        </span>
      </header>
      <div className="controls">
        <input
          type="search"
          placeholder="Search"
          aria-label="Search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          data-testid="search"
        />
        <select
          aria-label="Group by"
          value={groupBy}
          onChange={(e) => setGroupBy(e.target.value as GroupBy)}
        >
          <option value="category">By category</option>
          <option value="department">By department</option>
          <option value="none">One list</option>
        </select>
        <label className="check">
          <input
            type="checkbox"
            checked={hidePurchased}
            onChange={(e) => setHide(e.target.checked)}
            data-testid="hide-purchased"
          />
          Hide bought
        </label>
      </div>
      {error && (
        <p role="alert" className="error" data-testid="list-error">
          {error}
        </p>
      )}
      {view.sections.map((s) => (
        <section key={s.key} data-section={s.key}>
          {s.key && <h2>{s.key}</h2>}
          <ul className="items">
            {s.items.map((i) => (
              <ItemRow
                key={i.id}
                item={i}
                notesOpen={openNotes === i.id}
                onNotes={() => setOpenNotes(openNotes === i.id ? null : i.id)}
                onBuy={(q) => void buy(i, q)}
                onSaveNotes={(t) => void saveNote(i, t)}
                onDelete={() => void remove(i)}
              />
            ))}
          </ul>
        </section>
      ))}
      {view.hiddenCount > 0 && (
        <p className="muted" data-testid="hidden-count">
          {view.hiddenCount} bought and hidden
        </p>
      )}
      {view.sections.length === 0 && <p className="muted">Nothing matches.</p>}
      {view.removed.length > 0 && (
        <section data-testid="removed">
          <h2>Removed from the plan</h2>
          <ul className="items">
            {view.removed.map((i) => (
              <li key={i.id} className="removed">
                <s>{i.name}</s>
                {i.purchasedQty > 0 && (
                  <span className="muted"> · bought {qtyText(i.purchasedQty)}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <AddItem onAdd={add} />
      <footer className="foot">
        <button
          type="button"
          className="link"
          onClick={() =>
            void setListStatus(getCloud(), id, 'completed').then(() => goTo({ name: 'lists' }))
          }
          data-testid="complete"
        >
          Mark this list complete
        </button>
      </footer>
    </main>
  );
}

function ItemRow({
  item,
  notesOpen,
  onNotes,
  onBuy,
  onSaveNotes,
  onDelete,
}: {
  readonly item: Item;
  readonly notesOpen: boolean;
  readonly onNotes: () => void;
  readonly onBuy: (qty: number) => void;
  readonly onSaveNotes: (text: string) => void;
  readonly onDelete: () => void;
}) {
  const status = statusOf(item);
  const [text, setText] = useState(item.userNotes ?? '');
  return (
    <li data-status={status} data-testid="item" className={`item ${status}`}>
      <label className="tick">
        <input
          type="checkbox"
          checked={item.purchasedQty >= item.quantity}
          aria-label={`Bought ${item.name}`}
          onChange={() => onBuy(toggledQty(item))}
          data-testid="tick"
        />
      </label>
      <div className="what">
        <strong>{item.name}</strong>
        <span className="muted">
          {item.variantLabel ? `${item.variantLabel} · ` : ''}
          {item.extPrice !== null ? money(item.extPrice) : ''}
        </span>
        {item.userNotes && !notesOpen && <span className="note">{item.userNotes}</span>}
      </div>
      <div className="qty">
        <button
          type="button"
          aria-label={`One fewer ${item.name}`}
          onClick={() => onBuy(stepQty(item, -1))}
          data-testid="minus"
        >
          −
        </button>
        <span data-testid="qty">
          {qtyText(item.purchasedQty)}/{qtyText(item.quantity)}
        </span>
        <button
          type="button"
          aria-label={`One more ${item.name}`}
          onClick={() => onBuy(stepQty(item, 1))}
          data-testid="plus"
        >
          +
        </button>
      </div>
      <button
        type="button"
        className="link"
        onClick={onNotes}
        aria-label={`Notes for ${item.name}`}
        data-testid="notes-toggle"
      >
        ✎
      </button>
      {notesOpen && (
        <div className="notes">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => onSaveNotes(text)}
            placeholder="Note"
            aria-label="Note"
            data-testid="note"
          />
          {item.origin === 'mobile' && (
            <button type="button" className="link" onClick={onDelete} data-testid="delete-item">
              Remove this item
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function AddItem({
  onAdd,
}: {
  readonly onAdd: (name: string, qty: number) => Promise<{ ok: boolean; message?: string }>;
}) {
  const [name, setName] = useState('');
  const [qty, setQty] = useState('1');
  const [message, setMessage] = useState<string | null>(null);
  return (
    <form
      className="add"
      onSubmit={(e) => {
        e.preventDefault();
        void onAdd(name, Number(qty)).then((r) => {
          if (r.ok) {
            setName('');
            setQty('1');
            setMessage(null);
          } else setMessage(r.message ?? 'Could not add that');
        });
      }}
    >
      <h2>Add something</h2>
      <input
        placeholder="What"
        aria-label="New item"
        value={name}
        onChange={(e) => setName(e.target.value)}
        data-testid="new-name"
      />
      <input
        inputMode="decimal"
        aria-label="How many"
        value={qty}
        onChange={(e) => setQty(e.target.value)}
        data-testid="new-qty"
      />
      <button type="submit" data-testid="add-item">
        Add
      </button>
      {message && (
        <p role="alert" className="error">
          {message}
        </p>
      )}
    </form>
  );
}
