import { useEffect, useId, useRef, useState } from 'react';

/** A text box that commits on Enter or blur, reverts on Escape, and says why when the text is not acceptable. */
export function TextField({
  label,
  value,
  onCommit,
  multiline = false,
  testId,
  compact = false,
}: {
  readonly label: string;
  readonly value: string;
  /** Returns an error message, or `null` when the edit was accepted. */
  readonly onCommit: (text: string) => string | null;
  readonly multiline?: boolean;
  readonly testId?: string;
  /** No visible label (the field says what it is by its place); the name is still given to screen readers. */
  readonly compact?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const handled = useRef<string | null>(null);
  useEffect(() => {
    setText(value);
    setError(null);
    handled.current = null;
  }, [value]);
  const commit = (): void => {
    if (text === value || text === handled.current) return setError(null);
    // Enter commits and then blurs: the blur must not commit the same text a second time
    handled.current = text;
    const e = onCommit(text);
    setError(e);
    if (e !== null) handled.current = null;
    if (e === null) return;
  };
  const common = {
    id,
    value: text,
    'aria-invalid': error !== null,
    ...(compact ? { 'aria-label': label } : {}),
    'aria-describedby': error ? `${id}-err` : undefined,
    'data-testid': testId,
    onChange: (e: { target: { value: string } }) => setText(e.target.value),
    onBlur: commit,
  };
  return (
    <div className="field">
      {compact ? null : <label htmlFor={id}>{label}</label>}
      {multiline ? (
        <textarea rows={3} {...common} />
      ) : (
        <input
          type="text"
          {...common}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit();
              // done editing: hand the keyboard back, so Ctrl+Z undoes the document rather than the text box
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              setText(value);
              setError(null);
            }
            e.stopPropagation(); // typing must never trigger the viewport's or the app's single-key shortcuts
          }}
        />
      )}
      {error ? (
        <span id={`${id}-err`} className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
