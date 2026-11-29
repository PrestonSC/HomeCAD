import type { RecoveryEntry } from '../app/recovery';
import { Dialog } from './Dialog';

/** Shown at startup when the last session ended with unsaved work. */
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
  return (
    <Dialog title="Recover unsaved work?" onClose={onClose} testId="dialog-recovery">
      <p>HomeCAD closed with changes that were not saved. They were kept safe:</p>
      <ul className="recent-list">
        {entries.map((e) => (
          <li key={e.projectId} className="recovery-row">
            <span>
              <strong>{e.projectName}</strong>
              <span className="muted"> · {new Date(e.savedAt).toLocaleString()}</span>
            </span>
            <button type="button" className="primary" onClick={() => onRecover(e.projectId)}>
              Recover
            </button>
            <button type="button" onClick={() => onDiscard(e.projectId)}>
              Discard
            </button>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          Not now
        </button>
      </div>
    </Dialog>
  );
}
