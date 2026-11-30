import { useState } from 'react';
import type { RecoveryEntry } from '../app/recovery';
import { Dialog } from './Dialog';

/** "5 minutes ago", "yesterday": how long since the copy was kept, in words a person would use. */
export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (Number.isNaN(s)) return '';
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} minutes ago`;
  if (s < 86_400) {
    const h = Math.round(s / 3600);
    return `${h} hour${h === 1 ? '' : 's'} ago`;
  }
  const d = Math.round(s / 86_400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** Offered at startup when the last session ended with unsaved work, and from File → Recover Unsaved Work. */
export function RecoveryDialog({
  entries,
  onRecover,
  onDiscard,
  onClose,
}: {
  readonly entries: readonly RecoveryEntry[];
  readonly onRecover: (projectId: string) => void;
  readonly onDiscard: (projectId: string) => void;
  readonly onClose: () => void;
}) {
  // throwing work away takes a second click, on the row's own button
  const [sure, setSure] = useState<string | null>(null);
  const [sureAll, setSureAll] = useState(false);
  return (
    <Dialog title="Recover unsaved work?" onClose={onClose} testId="dialog-recovery">
      <p>
        HomeCAD closed with changes that were not saved. They were kept safe. Recovering puts them
        back as an unsaved project: save it to keep it.
      </p>
      <ul className="recent-list">
        {entries.map((e) => (
          <li key={e.projectId} className="recovery-row">
            <span>
              <strong>{e.projectName}</strong>
              <span className="muted"> · {e.file ? `from ${e.file.name}` : 'never saved'}</span>
              <br />
              <span className="muted" title={new Date(e.savedAt).toLocaleString()}>
                kept {ago(e.savedAt)}
              </span>
            </span>
            <button type="button" className="primary" onClick={() => onRecover(e.projectId)}>
              Recover
            </button>
            {sure === e.projectId ? (
              <button
                type="button"
                className="danger"
                onClick={() => {
                  setSure(null);
                  onDiscard(e.projectId);
                }}
              >
                Really discard
              </button>
            ) : (
              <button type="button" onClick={() => setSure(e.projectId)}>
                Discard
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        {entries.length > 1 ? (
          <button
            type="button"
            className={sureAll ? 'danger' : ''}
            onClick={() => {
              if (!sureAll) return setSureAll(true);
              entries.forEach((e) => onDiscard(e.projectId));
            }}
          >
            {sureAll ? 'Really discard all' : 'Discard all'}
          </button>
        ) : null}
        <button type="button" onClick={onClose}>
          Not now
        </button>
      </div>
      <p className="muted small">
        Not now keeps them: File → Recover Unsaved Work brings this back.
      </p>
    </Dialog>
  );
}
