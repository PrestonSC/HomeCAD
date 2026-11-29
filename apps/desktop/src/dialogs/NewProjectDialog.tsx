import { useState } from 'react';
import { DEFAULT_NEW_PROJECT, TEMPLATES, type NewProjectOptions } from '../app/new-project';
import { Dialog } from './Dialog';

export function NewProjectDialog({
  onCreate,
  onClose,
}: {
  readonly onCreate: (options: NewProjectOptions) => void;
  readonly onClose: () => void;
}) {
  const [options, setOptions] = useState<NewProjectOptions>(DEFAULT_NEW_PROJECT);
  const set = <K extends keyof NewProjectOptions>(k: K, v: NewProjectOptions[K]): void =>
    setOptions((o) => ({ ...o, [k]: v }));
  return (
    <Dialog title="New project" onClose={onClose} testId="dialog-new">
      <form
        className="dialog-form"
        onSubmit={(e) => {
          e.preventDefault();
          onCreate(options);
        }}
      >
        <label className="field">
          <span>Name</span>
          <input
            autoFocus
            value={options.name}
            data-testid="new-name"
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => set('name', e.target.value)}
          />
        </label>
        <fieldset className="field-group">
          <legend>Units</legend>
          {(
            [
              ['imperial', 'Imperial (feet and inches)'],
              ['metric', 'Metric (metres and millimetres)'],
            ] as const
          ).map(([id, label]) => (
            <label key={id} className="field-check">
              <input
                type="radio"
                name="units"
                checked={options.unitSystem === id}
                onChange={() => set('unitSystem', id)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <fieldset className="field-group">
          <legend>Start from</legend>
          {TEMPLATES.map((t) => (
            <label key={t.id} className="field-check template">
              <input
                type="radio"
                name="template"
                checked={options.template === t.id}
                onChange={() => set('template', t.id)}
              />
              <span>
                <strong>{t.label}</strong>
                <span className="muted"> {t.description}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="dialog-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Create
          </button>
        </div>
      </form>
    </Dialog>
  );
}
