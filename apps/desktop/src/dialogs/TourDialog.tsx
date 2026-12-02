import { useEffect, useState } from 'react';
import { Dialog } from './Dialog';

/** The one-minute tour: where things are, in the order a first project meets them. */
export const TOUR_STEPS: ReadonlyArray<{
  readonly title: string;
  readonly text: string;
  /** The part of the screen this step is about: outlined while it is showing. */
  readonly target: string;
}> = [
  {
    title: '1. Choose a tool',
    text: "The buttons along the top are menus of tools: Building has walls, floors, roofs, doors and windows; Outdoor has decks, fences and pools; Plumbing and Electrical have fixtures, pipes and cable. Pick one, then click in the 3D view. While a tool is active the line under the toolbar says what to click next, and you can type an exact size (16',12') and press Enter. Esc cancels.",
    target: '[data-testid=toolbar]',
  },
  {
    title: '2. Look around',
    text: 'Orbit with the middle mouse button (or right-drag), pan with Shift and the middle button, zoom with the wheel. The cube in the corner jumps to the top, front and side views. The Plan tab shows the project from above.',
    target: '[data-testid=viewport-3d]',
  },
  {
    title: '3. Find things to place',
    text: 'The Catalog tab on the left has every board, sheet, fastener, fixture and appliance, with prices. Narrow it by Job or Category, double-click an item, and press P to place it. Pieces that say "cut to fit a bay" snap into the stud or joist bay you point at.',
    target: '[data-testid=panel-left]',
  },
  {
    title: '4. Change what you made',
    text: 'Click anything to select it. The Properties panel on the right lists its settings: size, height, spacing, materials. Change a number and the model rebuilds. Hold Shift to pick several things, and drag an arrow to move the selection.',
    target: '[data-testid=panel-right]',
  },
  {
    title: '5. See what to buy',
    text: 'The bottom drawer has the Material List (every board, screw and bag counted, with a price), the Cut List (how to cut stock lengths with the least waste) and Problems (things to fix, and what to do next). Ctrl+Z undoes any step, and Ctrl+K searches commands, tools and catalog items.',
    target: '[data-testid=drawer]',
  },
];

export function TourDialog({ onClose }: { readonly onClose: () => void }) {
  const [i, setI] = useState(0);
  const step = TOUR_STEPS[i]!;
  const last = i === TOUR_STEPS.length - 1;
  // outline the part of the screen the step is about
  useEffect(() => {
    const el = document.querySelector(step.target);
    el?.classList.add('tour-target');
    return () => el?.classList.remove('tour-target');
  }, [step.target]);
  return (
    <Dialog title="A one-minute tour" onClose={onClose} testId="dialog-tour" className="tour">
      <p className="muted">
        Step {i + 1} of {TOUR_STEPS.length}
      </p>
      <h3>{step.title}</h3>
      <p data-testid="tour-text">{step.text}</p>
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          {last ? 'Close' : 'Skip'}
        </button>
        {i > 0 ? (
          <button type="button" onClick={() => setI(i - 1)}>
            Back
          </button>
        ) : null}
        {last ? null : (
          <button
            type="button"
            className="primary"
            data-testid="tour-next"
            autoFocus
            onClick={() => setI(i + 1)}
          >
            Next
          </button>
        )}
      </div>
    </Dialog>
  );
}
