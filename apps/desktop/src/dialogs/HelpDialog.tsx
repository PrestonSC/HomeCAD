import { useEffect, useMemo, useRef, useState } from 'react';
import { GROUPS, TOPICS, topicText, type Block, type Topic } from '../help/content';
import { scoreMatch } from '../shell/search-model';
import type { ToolId } from '../tools/tool-manager';

export interface ExampleEntry {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly file: string;
}
export interface ShortcutRow {
  readonly title: string;
  readonly keys: string;
  readonly menu: string;
}

const SHORTCUTS_TOPIC: Topic = {
  id: 'shortcuts',
  group: 'Help',
  title: 'Keyboard shortcuts',
  summary: 'Every shortcut, as set up now (including any you changed in keybindings.json).',
  blocks: [],
};
const EXAMPLES_TOPIC_ID = 'examples';

/**
 * Help → Help and Guides: a window with a list of topics on the left (searchable) and the page on the right. Tool pages have a
 * "Try it" button that starts the tool, and pages link to example projects that open as new projects.
 */
export function HelpDialog({
  initialTopic,
  examples,
  shortcuts,
  onTryTool,
  onOpenExample,
  onClose,
}: {
  readonly initialTopic?: string | undefined;
  readonly examples: readonly ExampleEntry[] | 'loading' | 'unavailable';
  readonly shortcuts: readonly ShortcutRow[];
  readonly onTryTool: (id: ToolId) => void;
  readonly onOpenExample: (file: string) => void;
  readonly onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [topicId, setTopicId] = useState(initialTopic ?? 'welcome');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
    };
  }, []);
  const topics = useMemo(() => [...TOPICS, SHORTCUTS_TOPIC], []);
  const matches = useMemo(() => {
    const q = query.trim();
    if (!q) return null;
    return topics
      .map((t) => ({ t, s: scoreMatch(q, topicText(t)) + scoreMatch(q, t.title) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.t);
  }, [query, topics]);
  const topic = topics.find((t) => t.id === topicId) ?? topics[0]!;
  const body = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    body.current?.scrollTo?.({ top: 0 });
    nav.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [topicId]);
  const open = (id: string): void => setTopicId(id);

  const renderBlock = (b: Block, i: number) => {
    if ('p' in b) return <p key={i}>{b.p}</p>;
    if ('h' in b) return <h4 key={i}>{b.h}</h4>;
    if ('tip' in b)
      return (
        <p key={i} className="help-tip">
          <strong>Tip: </strong>
          {b.tip}
        </p>
      );
    if ('steps' in b)
      return (
        <ol key={i}>
          {b.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      );
    if ('list' in b)
      return (
        <ul key={i}>
          {b.list.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      );
    if ('tryTool' in b)
      return (
        <p key={i}>
          <button
            type="button"
            className="primary"
            data-testid="help-try"
            onClick={() => {
              onClose();
              onTryTool(b.tryTool);
            }}
          >
            {b.label}
          </button>
        </p>
      );
    const entry = Array.isArray(examples) ? examples.find((e) => e.id === b.example) : undefined;
    return (
      <p key={i}>
        <button
          type="button"
          data-testid="help-example"
          disabled={!entry}
          title={entry?.description}
          onClick={() => entry && onOpenExample(entry.file)}
        >
          {b.label}
        </button>
      </p>
    );
  };

  return (
    <dialog
      ref={dialog}
      className="dialog help-dialog"
      aria-label="Help"
      data-testid="help-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header className="help-head">
        <h2>Help and guides</h2>
        <input
          type="search"
          aria-label="Search help"
          placeholder="Search help…"
          data-testid="help-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="button" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="help-layout">
        <nav className="help-nav" aria-label="Help topics" ref={nav}>
          {matches ? (
            matches.length === 0 ? (
              <p className="muted">Nothing found for “{query}”.</p>
            ) : (
              <ul>
                {matches.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      className="link"
                      aria-current={t.id === topic.id}
                      onClick={() => open(t.id)}
                    >
                      {t.title}
                    </button>
                    <div className="muted">{t.summary}</div>
                  </li>
                ))}
              </ul>
            )
          ) : (
            GROUPS.map((g) => (
              <section key={g}>
                <h3>{g}</h3>
                <ul>
                  {topics
                    .filter((t) => t.group === g)
                    .map((t) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          className="link"
                          data-testid={`help-topic-${t.id}`}
                          aria-current={t.id === topic.id}
                          onClick={() => open(t.id)}
                        >
                          {t.title}
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            ))
          )}
        </nav>
        <article className="help-body" ref={body} data-testid="help-body">
          <h3>{topic.title}</h3>
          <p className="muted">{topic.summary}</p>
          {topic.blocks.map(renderBlock)}
          {topic.id === 'shortcuts' ? (
            <table className="help-table">
              <tbody>
                {shortcuts.map((s) => (
                  <tr key={`${s.menu}/${s.title}`}>
                    <td>{s.title}</td>
                    <td>
                      <kbd>{s.keys}</kbd>
                    </td>
                    <td className="muted">{s.menu}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {topic.id === EXAMPLES_TOPIC_ID ? (
            examples === 'loading' ? (
              <p className="muted">Loading the list…</p>
            ) : examples === 'unavailable' ? (
              <p className="muted">The example projects could not be found.</p>
            ) : (
              <ul className="help-examples">
                {examples.map((e) => (
                  <li key={e.id}>
                    <strong>{e.title}</strong>
                    <p>{e.description}</p>
                    <button
                      type="button"
                      data-testid={`help-open-${e.id}`}
                      onClick={() => onOpenExample(e.file)}
                    >
                      Open this example
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </article>
      </div>
    </dialog>
  );
}
