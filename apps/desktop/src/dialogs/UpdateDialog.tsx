import { useEffect, useState } from 'react';
import { APP_VERSION } from '../app/project-session';
import { checkForUpdate, type UpdateResult } from '../app/update-check';
import { Dialog } from './Dialog';

/** Help → Check for Updates: asks GitHub whether a newer release exists, and offers the download page. Nothing is installed. */
export function UpdateDialog({
  checkOnStart,
  onCheckOnStart,
  onOpen,
  onClose,
}: {
  readonly checkOnStart: boolean;
  readonly onCheckOnStart: (on: boolean) => void;
  readonly onOpen: (url: string) => void;
  readonly onClose: () => void;
}) {
  const [result, setResult] = useState<UpdateResult | null>(null);
  useEffect(() => {
    let cancelled = false;
    void checkForUpdate(APP_VERSION).then((r) => !cancelled && setResult(r));
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <Dialog title="Check for updates" onClose={onClose} testId="dialog-updates">
      <p className="muted">You have HomeCAD {APP_VERSION}.</p>
      {!result ? <p role="status">Checking…</p> : null}
      {result?.kind === 'current' ? (
        <p role="status" data-testid="update-current">
          You have the latest version.
        </p>
      ) : null}
      {result?.kind === 'error' ? (
        <p role="alert" data-testid="update-error">
          {result.message}. Check your connection and try again.
        </p>
      ) : null}
      {result?.kind === 'available' ? (
        <div data-testid="update-available">
          <p>
            <strong>Version {result.version} is available.</strong>
          </p>
          {result.notes ? <pre className="release-notes">{result.notes}</pre> : null}
          <p className="muted">
            This opens the download page in your browser. Install it over the current version; your
            projects are not touched.
          </p>
        </div>
      ) : null}
      <label className="field-check">
        <input
          type="checkbox"
          checked={checkOnStart}
          data-testid="update-on-start"
          onChange={(e) => onCheckOnStart(e.target.checked)}
        />
        Look for updates when HomeCAD starts
      </label>
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          Close
        </button>
        {result?.kind === 'available' ? (
          <button
            type="button"
            className="primary"
            data-testid="update-download"
            onClick={() => onOpen(result.url)}
          >
            Open download page
          </button>
        ) : null}
      </div>
    </Dialog>
  );
}
