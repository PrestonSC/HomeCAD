import { resolverForProject } from '@homecad/catalog';
import {
  parseGeneratedPartId,
  type Assembly,
  type Part,
  type ProjectDocument,
  type SelectionItem,
} from '@homecad/core';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { AppController } from '../app/app-controller';
import { useApp, useAppState, useSelectionState } from '../app/app-context';
import {
  addRule,
  describeRule,
  parseRuleValue,
  PATTERNS,
  removeRule,
  type FasteningRule,
} from './fastening';
import {
  AXES,
  baseFields,
  describeDims,
  readAngle,
  readLength,
  showLength,
  withPosition,
  withYawDegrees,
  yawDegrees,
  type Axis,
  type FieldSpec,
  type UnitSettings,
} from './fields';

/** A text box that commits on Enter or blur, reverts on Escape, and says why when the text is not acceptable. */
function TextField({
  label,
  value,
  onCommit,
  multiline = false,
  testId,
}: {
  readonly label: string;
  readonly value: string;
  /** Returns an error message, or `null` when the edit was accepted. */
  readonly onCommit: (text: string) => string | null;
  readonly multiline?: boolean;
  readonly testId?: string;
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
    'aria-describedby': error ? `${id}-err` : undefined,
    'data-testid': testId,
    onChange: (e: { target: { value: string } }) => setText(e.target.value),
    onBlur: commit,
  };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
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

function CheckField({
  label,
  checked,
  onChange,
  testId,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (v: boolean) => void;
  readonly testId?: string;
}) {
  return (
    <label className="field field-check">
      <input
        type="checkbox"
        checked={checked}
        data-testid={testId}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

function Fact({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  );
}

type Entity = Part | Assembly;

/** Name, notes, hidden and locked: generated from the schema's field list, applied with the right command for the entity. */
function CommonFields({
  kind,
  entity,
  app,
}: {
  readonly kind: 'part' | 'assembly';
  readonly entity: Entity;
  readonly app: AppController;
}) {
  const fields: FieldSpec[] = useMemo(() => baseFields(), []);
  const patch = (p: Record<string, unknown>): void => {
    app.bus.dispatch({ type: `${kind}.update`, payload: { id: entity.id, patch: p } });
  };
  return (
    <>
      {fields.map((f) => {
        const value = (entity as unknown as Record<string, unknown>)[f.key];
        if (f.widget === 'checkbox')
          return (
            <CheckField
              key={f.key}
              label={f.label}
              checked={value === true}
              testId={`prop-${f.key}`}
              onChange={(v) => patch({ [f.key]: v })}
            />
          );
        return (
          <TextField
            key={f.key}
            label={f.label}
            value={typeof value === 'string' ? value : ''}
            multiline={f.widget === 'multiline'}
            testId={`prop-${f.key}`}
            onCommit={(t) => {
              if (f.key === 'name' || f.key === 'notes') patch({ [f.key]: t });
              return null;
            }}
          />
        );
      })}
    </>
  );
}

function LayerField({
  kind,
  entity,
  doc,
  app,
}: {
  readonly kind: 'part' | 'assembly';
  readonly entity: Entity;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const id = useId();
  const layers = Object.values(doc.layers);
  if (layers.length === 0) return null;
  return (
    <div className="field">
      <label htmlFor={id}>Layer</label>
      <select
        id={id}
        data-testid="prop-layer"
        value={entity.layerId ?? ''}
        onChange={(e) => {
          if (e.target.value)
            app.bus.dispatch({
              type: `${kind}.update`,
              payload: { id: entity.id, patch: { layerId: e.target.value } },
            });
        }}
      >
        <option value="" disabled>
          No layer
        </option>
        {layers.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function PlacementFields({
  transform,
  units,
  onChange,
}: {
  readonly transform: Part['transform'];
  readonly units: UnitSettings;
  readonly onChange: (t: Part['transform']) => void;
}) {
  return (
    <fieldset className="field-group">
      <legend>Position</legend>
      {AXES.map((axis: Axis) => (
        <TextField
          key={axis}
          label={axis.toUpperCase()}
          value={showLength(transform.position[axis], units)}
          testId={`prop-pos-${axis}`}
          onCommit={(t) => {
            const r = readLength(t, units);
            if (!r.ok) return r.message;
            onChange(withPosition(transform, axis, r.mm));
            return null;
          }}
        />
      ))}
      <TextField
        label="Rotation (°)"
        value={String(yawDegrees(transform))}
        testId="prop-yaw"
        onCommit={(t) => {
          const r = readAngle(t);
          if (!r.ok) return r.message;
          onChange(withYawDegrees(transform, r.deg));
          return null;
        }}
      />
    </fieldset>
  );
}

/** Fasteners the part is counted with, without drawing each one: "2 screws per joint", "1 nail per inch". */
function FasteningEditor({
  part,
  doc,
  app,
}: {
  readonly part: Part;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const resolver = useMemo(() => resolverForProject(doc), [doc]);
  const fasteners = useMemo(
    () => resolver.items({ category: 'fastener' }).filter((i) => i.kind === 'unit'),
    [resolver],
  );
  const [itemId, setItemId] = useState('');
  const [pattern, setPattern] = useState<FasteningRule['pattern']>('perJoint');
  const [value, setValue] = useState('2');
  const [problem, setProblem] = useState<string | null>(null);
  const rules = part.fastening?.rules ?? [];
  const save = (fastening: { rules: FasteningRule[] }): void => {
    app.bus.dispatch({ type: 'part.update', payload: { id: part.id, patch: { fastening } } });
  };
  const add = (): void => {
    const n = parseRuleValue(value);
    const chosen = itemId || fasteners[0]?.id;
    if (!chosen) return setProblem('There are no fasteners in the catalog');
    if (n === null) return setProblem('Enter a number more than zero');
    setProblem(null);
    save(addRule(part.fastening, { catalogItemId: chosen, pattern, value: n }));
  };
  return (
    <fieldset className="field-group" data-testid="fastening">
      <legend>Fasteners</legend>
      {rules.length === 0 ? <p className="muted">None counted with this part.</p> : null}
      <ul className="fastening-list">
        {rules.map((r, i) => (
          <li key={i}>
            <span>{describeRule(r, (id) => resolver.get(id)?.name)}</span>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Remove rule ${i + 1}`}
              onClick={() => save(removeRule(part.fastening, i))}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="field">
        <select
          aria-label="Fastener"
          value={itemId || fasteners[0]?.id || ''}
          onChange={(e) => setItemId(e.target.value)}
        >
          {fasteners.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <div className="fastening-row">
          <input
            aria-label="How many"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
          <select
            aria-label="Pattern"
            value={pattern}
            onChange={(e) => setPattern(e.target.value as FasteningRule['pattern'])}
          >
            {PATTERNS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <button type="button" onClick={add}>
            Add
          </button>
        </div>
        {problem ? (
          <span className="field-error" role="alert">
            {problem}
          </span>
        ) : null}
      </div>
    </fieldset>
  );
}

function PartEditor({
  part,
  doc,
  app,
  readOnly,
}: {
  readonly part: Part;
  readonly doc: ProjectDocument;
  readonly app: AppController;
  readonly readOnly?: boolean;
}) {
  const resolver = useMemo(() => resolverForProject(doc), [doc]);
  const item = resolver.get(part.catalogItemId);
  const units = doc.settings;
  return (
    <div data-testid="properties-part">
      <h3>{part.name || item?.name || part.catalogItemId}</h3>
      <dl className="facts">
        <Fact label="Material" value={item?.name ?? part.catalogItemId} />
        <Fact label="Size" value={describeDims(part.dims, units)} />
        {part.ownerAssemblyId ? (
          <Fact
            label="Part of"
            value={doc.assemblies[part.ownerAssemblyId]?.name || 'an assembly'}
          />
        ) : null}
      </dl>
      {readOnly ? null : (
        <>
          <CommonFields kind="part" entity={part} app={app} />
          <LayerField kind="part" entity={part} doc={doc} app={app} />
          <FasteningEditor part={part} doc={doc} app={app} />
          <PlacementFields
            transform={part.transform}
            units={units}
            onChange={(transform) =>
              app.bus.dispatch({ type: 'part.place', payload: { id: part.id, transform } })
            }
          />
          {part.dims.kind === 'linear' ? (
            <TextField
              label="Length"
              value={showLength(part.dims.length, units)}
              testId="prop-length"
              onCommit={(t) => {
                const r = readLength(t, units);
                if (!r.ok) return r.message;
                if (!(r.mm > 0)) return 'Length must be more than zero';
                const res = app.bus.dispatch({
                  type: 'part.update',
                  payload: {
                    id: part.id,
                    patch: {
                      dims: {
                        ...(part.dims as Extract<Part['dims'], { kind: 'linear' }>),
                        length: r.mm,
                      },
                    },
                  },
                });
                return res.ok ? null : res.error.message;
              }}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

function AssemblyEditor({
  assembly,
  doc,
  app,
}: {
  readonly assembly: Assembly;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const owned = Object.values(doc.parts).filter((p) => p.ownerAssemblyId === assembly.id).length;
  return (
    <div data-testid="properties-assembly">
      <h3>{assembly.name || assembly.type}</h3>
      <dl className="facts">
        <Fact label="Type" value={assembly.type} />
        <Fact label="Parts" value={String(owned)} />
      </dl>
      <CommonFields kind="assembly" entity={assembly} app={app} />
      <LayerField kind="assembly" entity={assembly} doc={doc} app={app} />
      <PlacementFields
        transform={assembly.placement}
        units={doc.settings}
        onChange={(placement) =>
          app.bus.dispatch({ type: 'assembly.place', payload: { id: assembly.id, placement } })
        }
      />
      <p className="muted">Parameters are edited here once this assembly type has a generator.</p>
    </div>
  );
}

function describeItem(item: SelectionItem, doc: ProjectDocument): string {
  switch (item.kind) {
    case 'structure':
      return doc.structures[item.id]?.name || 'Structure';
    case 'level':
      return doc.levels[item.id]?.name || 'Level';
    case 'group':
      return doc.groups[item.id]?.name || 'Group';
    case 'annotation':
      return 'Annotation';
    case 'generatedPart':
      return `${doc.assemblies[item.assemblyId]?.name || 'Assembly'} › ${item.roleKey}`;
    default:
      return item.kind;
  }
}

/** The properties of whatever is selected. Every edit is a command, so it shows up in Undo. */
export function PropertiesPanel() {
  const app = useApp();
  const { file, doc } = useAppState();
  const { selection } = useSelectionState();
  const items = selection.items;

  if (items.length === 0)
    return (
      <div className="panel-body" data-testid="panel-properties">
        <p className="muted">Nothing selected.</p>
        <p className="muted">{file ? `File: ${file.name}` : 'Not saved yet'}</p>
      </div>
    );
  if (items.length > 1)
    return (
      <div className="panel-body" data-testid="panel-properties">
        <h3>{items.length} items selected</h3>
        <p className="muted">Select one thing to edit its properties.</p>
      </div>
    );
  const item = items[0]!;
  let body;
  if (item.kind === 'part' && doc.parts[item.id])
    body = <PartEditor part={doc.parts[item.id]!} doc={doc} app={app} />;
  else if (item.kind === 'assembly' && doc.assemblies[item.id])
    body = <AssemblyEditor assembly={doc.assemblies[item.id]!} doc={doc} app={app} />;
  else if (item.kind === 'generatedPart') {
    const g = parseGeneratedPartId(`${item.assemblyId}#${item.roleKey}`);
    body = (
      <div data-testid="properties-generated">
        <h3>{describeItem(item, doc)}</h3>
        <p className="muted">
          A generated part: change its assembly, or override it (coming with the generators).
          {g ? '' : ''}
        </p>
      </div>
    );
  } else
    body = (
      <div data-testid="properties-other">
        <h3>{describeItem(item, doc)}</h3>
        <p className="muted">{item.kind[0]!.toUpperCase() + item.kind.slice(1)}</p>
      </div>
    );
  return (
    <div className="panel-body" data-testid="panel-properties">
      {body}
    </div>
  );
}
