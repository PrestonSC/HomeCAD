import { setPassword, signOut } from '@homecad/sync';
import { useEffect, useState } from 'react';
import { goTo } from './route';
import { getCloud } from './cloud';
import { fetchLists } from './data';
import { clearAll, loadLists, saveLists } from './storage';
import { money, type ListSummary } from './model';

const FILTERS: ReadonlyArray<ListSummary['status']> = ['active', 'completed', 'archived'];

/** The published lists, grouped by project. */
export function Lists({ email }: { readonly email: string }) {
  const [lists, setLists] = useState<ListSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ListSummary['status']>('active');

  useEffect(() => {
    let live = true;
    void fetchLists(getCloud()).then((r) => {
      if (!live) return;
      if (r.ok) {
        setLists(r.value);
        saveLists(r.value);
      } else {
        // no connection: show what was saved last time
        const saved = loadLists();
        if (saved) setLists(saved);
        else setError(r.message);
      }
    });
    return () => {
      live = false;
    };
  }, []);

  const shown = (lists ?? []).filter((l) => l.status === filter);
  const byProject = new Map<string, ListSummary[]>();
  for (const l of shown) byProject.set(l.projectName, [...(byProject.get(l.projectName) ?? []), l]);

  return (
    <main className="screen" data-testid="lists">
      <header className="bar">
        <h1>Lists</h1>
        <button
          type="button"
          className="link"
          onClick={() => void signOut(getCloud()).then(clearAll)}
          data-testid="sign-out"
          aria-label={`Sign out ${email}`}
        >
          Sign out
        </button>
      </header>
      <div className="tabs" role="tablist">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {lists === null && !error && <p className="muted">Loading…</p>}
      {lists !== null && shown.length === 0 && (
        <p className="muted" data-testid="no-lists">
          {lists.length === 0
            ? 'Nothing here yet. Publish a material list from HomeCAD on your computer.'
            : `No ${filter} lists.`}
        </p>
      )}
      {[...byProject].map(([project, ls]) => (
        <section key={project}>
          <h2>{project || 'Project'}</h2>
          {ls.map((l) => (
            <button
              key={l.id}
              type="button"
              className="card"
              data-testid="list-card"
              onClick={() => goTo({ name: 'list', id: l.id })}
            >
              <strong>{l.name}</strong>
              <span className="muted">{l.scopeDescription}</span>
              <span className="muted">
                {money(l.total, l.currency)} · v{l.revision} ·{' '}
                {new Date(l.updatedAt).toLocaleDateString()}
              </span>
            </button>
          ))}
        </section>
      ))}
      <DesktopPassword />
    </main>
  );
}

/** The desktop app signs in with email and password: this sets it. */
function DesktopPassword() {
  const [text, setText] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  return (
    <form
      className="add"
      onSubmit={(e) => {
        e.preventDefault();
        void setPassword(getCloud(), text).then((r) => {
          setMessage(r.ok ? 'Saved. Use it to sign in on the computer.' : r.message);
          if (r.ok) setText('');
        });
      }}
    >
      <h2>Computer sign-in password</h2>
      <input
        type="password"
        autoComplete="new-password"
        aria-label="New password"
        placeholder="At least 8 characters"
        value={text}
        onChange={(e) => setText(e.target.value)}
        data-testid="desktop-password"
      />
      <button type="submit" data-testid="save-password">
        Save
      </button>
      {message && (
        <p className="muted" role="status" data-testid="password-message">
          {message}
        </p>
      )}
    </form>
  );
}
