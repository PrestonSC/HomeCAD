import type { FileRef, RecentFile } from '../platform/types';
import { Dialog } from './Dialog';

export function RecentDialog({
  recents,
  onOpen,
  onClose,
}: {
  readonly recents: readonly RecentFile[];
  readonly onOpen: (ref: FileRef) => void;
  readonly onClose: () => void;
}) {
  return (
    <Dialog title="Open recent" onClose={onClose} testId="dialog-recent">
      {recents.length === 0 ? (
        <p className="muted">Nothing here yet. Projects you open or save show up in this list.</p>
      ) : (
        <ul className="recent-list">
          {recents.map((r) => (
            <li key={r.ref.id}>
              <button type="button" onClick={() => onOpen(r.ref)}>
                <strong>{r.projectName ?? r.ref.name}</strong>
                <span className="muted">
                  {r.ref.name} · {new Date(r.openedAt).toLocaleString()}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
