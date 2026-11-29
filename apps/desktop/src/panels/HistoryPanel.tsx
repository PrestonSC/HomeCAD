import { useApp, useAppState } from '../app/app-context';

/** Every step you can undo (oldest at the top), then the ones you undid. Click a step to go back or forward to it. */
export function HistoryPanel() {
  const app = useApp();
  const { history, dirty } = useAppState();
  const { undo, redo } = history;
  if (undo.length === 0 && redo.length === 0)
    return (
      <div className="panel-body" data-testid="panel-history">
        <p className="muted">Nothing to undo.</p>
        <p className="muted">Nothing to redo.</p>
      </div>
    );
  return (
    <div className="panel-body" data-testid="panel-history">
      <ol className="history-list" aria-label="History">
        {undo.map((label, i) => {
          const current = i === undo.length - 1;
          return (
            <li key={`u${i}`}>
              <button
                type="button"
                className="history-step"
                data-state={current ? 'current' : 'done'}
                aria-current={current ? 'step' : undefined}
                onClick={() => app.goToHistory(i)}
              >
                <span className="history-mark" aria-hidden="true">
                  {current ? '▸' : ''}
                </span>
                {label}
              </button>
            </li>
          );
        })}
        {redo.map((label, i) => (
          <li key={`r${i}`}>
            <button
              type="button"
              className="history-step"
              data-state="undone"
              onClick={() => app.goToHistory(-1 - i)}
            >
              <span className="history-mark" aria-hidden="true" />
              {label}
            </button>
          </li>
        ))}
      </ol>
      <p className="muted">{dirty ? 'Unsaved changes' : 'Saved'}</p>
    </div>
  );
}
