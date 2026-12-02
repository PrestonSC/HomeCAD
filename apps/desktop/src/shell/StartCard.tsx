import { useState } from 'react';

/** Ready-made projects to start from (these are the example files). */
const TEMPLATES = [
  { label: 'a two-story house', file: 'house-with-roof.hcad' },
  { label: 'a deck with stairs', file: 'deck-stairs-railing.hcad' },
  { label: 'a pool and patio', file: 'pool-and-patio.hcad' },
  { label: 'a finished room', file: 'room-with-finishes.hcad' },
] as const;

const KEY = 'homecad.startCard.dismissed';
const read = (): boolean => {
  // the automated tests click all over an empty scene: they only see the card when they ask for it
  const q = typeof location === 'undefined' ? '' : location.search;
  if (q.includes('testhooks') && !q.includes('startcard')) return true;
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};

/**
 * What to do first in an empty project: a few big buttons over the 3D view. It goes away when something is drawn, when a button is
 * pressed, or for good with "Do not show this again".
 */
export function StartCard({
  onWalls,
  onDeck,
  onCatalog,
  onExamples,
  onHelp,
  onTemplate,
  onTour,
}: {
  readonly onWalls: () => void;
  readonly onDeck: () => void;
  readonly onCatalog: () => void;
  readonly onExamples: () => void;
  readonly onHelp: () => void;
  /** Opens one of the example projects, by file name. */
  readonly onTemplate: (file: string) => void;
  readonly onTour: () => void;
}) {
  const [hidden, setHidden] = useState(read);
  if (hidden) return null;
  const go = (fn: () => void) => () => {
    setHidden(true);
    fn();
  };
  const never = (): void => {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* the card just comes back next time */
    }
    setHidden(true);
  };
  return (
    <section className="start-card" data-testid="start-card" aria-label="Getting started">
      <h2>Start your project</h2>
      <p>Pick one, or just press a tool above. Help lists every shortcut.</p>
      <div className="start-card-buttons">
        <button type="button" className="primary" onClick={go(onWalls)}>
          Draw walls
          <small>Click corners; Enter to finish</small>
        </button>
        <button type="button" onClick={go(onDeck)}>
          Draw a deck
          <small>Click the corners of its outline</small>
        </button>
        <button type="button" onClick={go(onCatalog)}>
          Browse the Catalog
          <small>Double-click an item, then click to place it</small>
        </button>
        <button type="button" onClick={go(onExamples)}>
          Open an example
          <small>A small house or deck to look around</small>
        </button>
      </div>
      <div className="start-card-templates" data-testid="start-templates">
        <span>Or start from</span>
        {TEMPLATES.map((t) => (
          <button
            key={t.file}
            type="button"
            className="chip"
            onClick={go(() => onTemplate(t.file))}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="start-card-foot">
        <button type="button" className="link" onClick={go(onTour)}>
          Take a one-minute tour
        </button>
        <button type="button" className="link" onClick={go(onHelp)}>
          Read the help
        </button>
        <button type="button" className="link" onClick={never}>
          Do not show this again
        </button>
      </div>
    </section>
  );
}
