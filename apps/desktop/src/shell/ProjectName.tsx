import { useEffect, useRef, useState } from 'react';

interface Props {
  readonly name: string;
  readonly dirty: boolean;
  /** Set to start editing (F2 / Edit ▸ Rename Project…). Each new value starts an edit. */
  readonly editRequest: number;
  readonly onRename: (name: string) => void;
}

/** The project name in the top bar: click (or F2) to rename; Enter or leaving the field keeps it, Escape cancels. */
export function ProjectName({ name, dirty, editRequest, onRename }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const input = useRef<HTMLInputElement>(null);
  const seen = useRef(editRequest);

  useEffect(() => {
    if (editRequest !== seen.current) {
      seen.current = editRequest;
      setDraft(name);
      setEditing(true);
    }
  }, [editRequest, name]);

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  const finish = (commit: boolean): void => {
    setEditing(false);
    if (commit) onRename(draft);
  };

  if (editing) {
    return (
      <input
        ref={input}
        aria-label="Project name"
        data-testid="project-name-input"
        className="project-name-input"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') finish(true);
          else if (e.key === 'Escape') {
            e.stopPropagation();
            finish(false);
          }
        }}
      />
    );
  }
  return (
    <button
      className="project-name"
      data-testid="project-name"
      title="Rename project (F2)"
      onClick={() => {
        setDraft(name);
        setEditing(true);
      }}
    >
      {dirty && (
        <span aria-label="unsaved changes" className="dirty-dot">
          ●{' '}
        </span>
      )}
      {name}
    </button>
  );
}
