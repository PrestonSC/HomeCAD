import { resolverForProject } from '@homecad/catalog';
import { type Assembly, type Part, type ProjectDocument, type SelectionItem } from '@homecad/core';
import { useId, useMemo, useState } from 'react';
import { explodeCommand } from '@homecad/assemblies';
import { appIds } from '../app/project-session';
import { patioAroundPool } from '../app/pool-patio';
import { retainingAroundPool } from '../app/pool-retaining';
import {
  FINISH_LABELS,
  finishAssembly,
  finishesFor,
  finishesOn,
  type FinishKind,
} from '../app/finishes';
import { formatArea } from '@homecad/units';
import { PanelBreakers } from './PanelBreakers';
import { RailingEditor } from './RailingEditor';
import { ParamsForm } from './ParamsForm';
import { CableRunEditor } from './CableRunEditor';
import { CeilingFixtureEditor } from './CeilingFixtureEditor';
import { InsideObject } from './InsideObject';
import { MasonryEditor } from './MasonryEditor';
import { PoolEditor } from './PoolEditor';
import { CeilingEditor } from './CeilingEditor';
import { RackEditor } from './RackEditor';
import { WallBoxEditor } from './WallBoxEditor';
import { SketchEditor } from './SketchEditor';
import { WallLayers } from './WallLayers';
import { TextField } from './TextField';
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
      {!readOnly &&
      part.explodedFrom &&
      (doc.meta?.['exploded'] as Record<string, unknown> | undefined)?.[part.explodedFrom] ? (
        <div className="rebuild" data-testid="rebuild-assembly">
          <p className="muted">
            This came from an assembly that was exploded into parts. Rebuilding brings the assembly
            back with the settings it had; the{' '}
            {Object.values(doc.parts).filter((q) => q.explodedFrom === part.explodedFrom).length}{' '}
            parts made from it are replaced (any edits made to them by hand are lost).
          </p>
          <button
            type="button"
            data-testid="rebuild-assembly-button"
            onClick={() => {
              const id = part.explodedFrom!;
              const r = app.bus.dispatch({ type: 'assembly.restore', payload: { id } });
              if (r.ok) app.selection.select([{ kind: 'assembly', id }], 'replace');
              else app.notify('error', r.error.message);
            }}
          >
            Rebuild the assembly
          </button>
        </div>
      ) : null}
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
  // everything the assembly builds (and any part of it that was edited by hand and now stands on its own)
  const owned =
    app.parts().parts.filter((p) => p.id.startsWith(`${assembly.id}#`)).length +
    Object.values(doc.parts).filter((p) => p.ownerAssemblyId === assembly.id).length;
  return (
    <div data-testid="properties-assembly">
      <h3>{assembly.name || assembly.type}</h3>
      <dl className="facts">
        <Fact label="Type" value={assembly.type} />
        <Fact label="Parts" value={String(owned)} />
      </dl>
      <ParamsForm assembly={assembly} doc={doc} app={app} />
      {assembly.type === 'wall' && (
        <button
          type="button"
          data-testid="floor-on-wall"
          title="Builds a floor over this wall, at the top of it. Select several walls first to floor a whole room. No level needed."
          onClick={() =>
            app.buildFloorOnWalls(
              app.selection.selection.items.flatMap((i) => (i.kind === 'assembly' ? [i.id] : [])),
            )
          }
        >
          Build a floor on top of this wall
        </button>
      )}
      {assembly.type === 'deck' && (
        <button
          type="button"
          data-testid="deck-rail-round"
          title="A guard along every open side of the deck, bolted to the outer joists, in the style you choose in its Properties"
          onClick={() => app.railingRoundDeckHook?.(assembly.id)}
        >
          Add a railing round the open sides
        </button>
      )}
      {assembly.type === 'wall' && <WallLayers assembly={assembly} doc={doc} app={app} />}
      <SurfacesSection assembly={assembly} doc={doc} app={app} />
      {assembly.type === 'masonryWall' && <MasonryEditor assembly={assembly} doc={doc} app={app} />}
      {assembly.type === 'cableRun' && <CableRunEditor assembly={assembly} app={app} />}
      {assembly.type === 'railing' && <RailingEditor assembly={assembly} app={app} />}
      {assembly.type === 'fixture' &&
        ['panel', 'subpanel'].includes(String((assembly.params as { kind?: string }).kind)) && (
          <PanelBreakers assembly={assembly} doc={doc} app={app} />
        )}
      {assembly.type === 'ceilingFixture' && (
        <CeilingFixtureEditor assembly={assembly} doc={doc} app={app} />
      )}
      {assembly.type === 'ceiling' && <CeilingEditor assembly={assembly} app={app} />}
      {assembly.type === 'rack' && <RackEditor assembly={assembly} doc={doc} app={app} />}
      {assembly.type === 'wallBox' && <WallBoxEditor assembly={assembly} doc={doc} app={app} />}
      {assembly.type === 'pool' && <PoolEditor assembly={assembly} doc={doc} app={app} />}
      {assembly.type === 'pool' && <PoolActions assembly={assembly} doc={doc} app={app} />}
      <InsideObject assembly={assembly} doc={doc} app={app} />
      {/* what you change most (its size and make-up) comes first; the name, notes and exact position are here, below */}
      <details className="prop-general" open data-testid="prop-general">
        <summary>Name, notes and position</summary>
        <CommonFields kind="assembly" entity={assembly} app={app} />
        <LayerField kind="assembly" entity={assembly} doc={doc} app={app} />
        <PlacementFields
          transform={assembly.placement}
          units={doc.settings}
          onChange={(placement) =>
            app.bus.dispatch({ type: 'assembly.place', payload: { id: assembly.id, placement } })
          }
        />
      </details>
      <AssemblyEdits assembly={assembly} app={app} />
    </div>
  );
}

/** The faces of this assembly that finishes can go on, with what is already on them and a button for each finish that fits. */
function SurfacesSection({
  assembly,
  doc,
  app,
}: {
  readonly assembly: Assembly;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const surfaces = app.parts().surfaces.filter((s) => s.assemblyId === assembly.id);
  const on = finishesOn(doc, assembly.id);
  if (surfaces.length === 0 && on.length === 0) return null;
  const add = (kind: FinishKind, ids: readonly string[]): void => {
    const a = finishAssembly(doc, kind, ids, appIds);
    const r = app.bus.dispatch({ type: 'assembly.create', payload: { assembly: a } });
    if (r.ok) app.selection.select([{ kind: 'assembly', id: a.id }], 'replace');
    else app.notify('error', r.error.message);
  };
  return (
    <div className="surfaces" data-testid="surfaces">
      <h4>Surfaces</h4>
      <ul>
        {surfaces.map((s) => (
          <li key={s.id} data-testid="surface-row" data-surface={s.id}>
            <span>
              {s.label}{' '}
              <span className="muted">
                {formatArea(s.area, { system: doc.settings.unitSystem })}
              </span>
            </span>
            {finishesFor(s).map((k) => (
              <button
                key={k}
                type="button"
                data-testid={`finish-${k}`}
                onClick={() => add(k, [s.id])}
              >
                {FINISH_LABELS[k]}
              </button>
            ))}
          </li>
        ))}
      </ul>
      {assembly.type === 'wall' && (
        <p>
          {(['trimRun', 'crown'] as const).map((k) => (
            <button
              key={k}
              type="button"
              data-testid={`finish-all-${k}`}
              title="Put it on the inside face of every wall in the project"
              onClick={() =>
                add(
                  k,
                  app
                    .parts()
                    .surfaces.filter((s) => s.kind === 'wall' && s.id.endsWith('#interior'))
                    .map((s) => s.id),
                )
              }
            >
              {FINISH_LABELS[k]} on every inside wall
            </button>
          ))}
        </p>
      )}
      {on.length > 0 && (
        <p className="muted" data-testid="finishes-on">
          Finishes here:{' '}
          {on.map((a, i) => (
            <button
              key={a.id}
              type="button"
              className="link"
              onClick={() => app.selection.select([{ kind: 'assembly', id: a.id }], 'replace')}
            >
              {a.name || a.type}
              {i < on.length - 1 ? ',' : ''}
            </button>
          ))}
        </p>
      )}
    </div>
  );
}

/** What can be done with a pool as a whole. */
function PoolActions({
  assembly,
  doc,
  app,
}: {
  readonly assembly: Assembly;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  return (
    <div className="pool-actions">
      <button
        type="button"
        data-testid="pool-patio"
        onClick={() => {
          const patio = patioAroundPool(doc, assembly, appIds);
          if (!patio) return;
          const r = app.bus.dispatch({ type: 'assembly.create', payload: { assembly: patio } });
          if (r.ok) app.selection.select([{ kind: 'assembly', id: patio.id }], 'replace');
          else app.notify('error', r.error.message);
        }}
      >
        Add a paver patio round it
      </button>
      <button
        type="button"
        data-testid="pool-retaining"
        title="A pool is flat: where the ground beside it is higher than the coping, a wall holds the bank back"
        onClick={() => {
          const walls = retainingAroundPool(doc, assembly, app.terrain(), appIds);
          if (walls.length === 0) {
            app.notify(
              'info',
              'The ground beside this pool is not higher than its coping, so it needs no retaining wall.',
            );
            return;
          }
          const made: SelectionItem[] = [];
          for (const wall of walls) {
            const r = app.bus.dispatch({ type: 'assembly.create', payload: { assembly: wall } });
            if (r.ok) made.push({ kind: 'assembly', id: wall.id });
            else app.notify('error', r.error.message);
          }
          if (made.length > 0) app.selection.select(made, 'replace');
        }}
      >
        Add a retaining wall where it cuts into the bank
      </button>
    </div>
  );
}

/** The edits made to generated parts (and any that no longer fit), with a way to undo each, and Explode. */
function AssemblyEdits({
  assembly,
  app,
}: {
  readonly assembly: Assembly;
  readonly app: AppController;
}) {
  const keys = Object.keys(assembly.overrides).sort();
  const orphaned = new Set(app.parts().outputs.get(assembly.id)?.orphaned ?? []);
  const explode = (): void => {
    const out = app.parts().outputs.get(assembly.id);
    if (!out) return;
    const r = app.bus.dispatch(explodeCommand(app.store.getDoc(), assembly.id, out, appIds));
    if (!r.ok) app.notify('error', r.error.message);
  };
  return (
    <div data-testid="assembly-edits">
      <h4>Edits to parts</h4>
      {keys.length === 0 ? (
        <p className="muted">
          None. Select a part of this assembly to hide it or change its material.
        </p>
      ) : (
        <ul className="edit-list">
          {keys.map((k) => (
            <li key={k} data-orphaned={orphaned.has(k)}>
              <span>{k}</span>
              {orphaned.has(k) && <span className="muted"> (no longer matches a part)</span>}{' '}
              <button
                type="button"
                data-testid="edit-reset"
                onClick={() =>
                  app.bus.dispatch({
                    type: 'assembly.setOverride',
                    payload: { id: assembly.id, roleKey: k, override: null },
                  })
                }
              >
                Reset
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" data-testid="assembly-explode" onClick={explode}>
        Explode into parts
      </button>
    </div>
  );
}

/** One generated part: say what it is, and hide it or swap its material (an override on the assembly). */
function GeneratedPartEditor({
  assemblyId,
  roleKey,
  doc,
  app,
}: {
  readonly assemblyId: string;
  readonly roleKey: string;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const assembly = doc.assemblies[assemblyId];
  const part = app.parts().parts.find((p) => p.id === `${assemblyId}#${roleKey}`);
  const override = assembly?.overrides[roleKey];
  if (!assembly) return <p className="muted">This part's assembly is gone.</p>;
  const setOverride = (o: NonNullable<typeof override> | null): string | null => {
    const r = app.bus.dispatch({
      type: 'assembly.setOverride',
      payload: { id: assemblyId, roleKey, override: o },
    });
    return r.ok ? null : r.error.message;
  };
  return (
    <div data-testid="properties-generated">
      <h3>{roleKey}</h3>
      <dl className="facts">
        <Fact label="Assembly" value={assembly.name || assembly.type} />
        <Fact label="Item" value={part?.catalogItemId ?? '?'} />
      </dl>
      <TextField
        label="Material (catalog item)"
        value={override?.catalogItemId ?? part?.catalogItemId ?? ''}
        testId="generated-material"
        onCommit={(t) => {
          const id = t.trim();
          if (!app.catalog().has(id)) return `There is no catalog item '${id}'`;
          return setOverride({ ...override, catalogItemId: id });
        }}
      />
      <button
        type="button"
        data-testid="generated-hide"
        onClick={() => setOverride({ ...override, suppress: true })}
      >
        Hide this part (leave it out of the lists)
      </button>
      {override && (
        <button type="button" data-testid="generated-reset" onClick={() => setOverride(null)}>
          Reset edits to this part
        </button>
      )}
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

/** What can be done to several things at once: a floor over the walls among them, group, delete. */
function MultiActions({
  items,
  doc,
  app,
}: {
  readonly items: readonly SelectionItem[];
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const walls = items.flatMap((i) =>
    i.kind === 'assembly' && doc.assemblies[i.id]?.type === 'wall' ? [i.id] : [],
  );
  // a switch box and the lights picked with it
  const asms = items.flatMap((i) =>
    i.kind === 'assembly' && doc.assemblies[i.id] ? [doc.assemblies[i.id]!] : [],
  );
  const isSwitchBox = (a: Assembly): boolean =>
    a.type === 'wallBox' &&
    ((a.params as { devices?: Array<{ kind?: string }> }).devices ?? []).some(
      (d) =>
        d.kind === 'switch' ||
        d.kind === 'switch3way' ||
        d.kind === 'switch4way' ||
        d.kind === 'dimmer',
    );
  const isLight = (a: Assembly): boolean =>
    a.type === 'ceilingFixture' ||
    (a.type === 'fixture' &&
      /Light|light|chandelier|sconce/.test(String((a.params as { kind?: string }).kind ?? '')));
  const switchBox = asms.filter(isSwitchBox);
  const lights = asms.filter(isLight);
  return (
    <div className="multi-actions" data-testid="multi-actions">
      {walls.length > 0 && (
        <button
          type="button"
          data-testid="floor-on-walls"
          title="Builds one floor over the selected walls, at the top of them. No level needed."
          onClick={() => app.buildFloorOnWalls(walls)}
        >
          {walls.length > 1
            ? `Build a floor on top of these ${walls.length} walls`
            : 'Build a floor on top of this wall'}
        </button>
      )}
      {switchBox.length === 1 && lights.length > 0 && (
        <button
          type="button"
          data-testid="wire-switch"
          title="Runs a cable from the switch to each selected light, in the size its circuit needs."
          onClick={() =>
            app.wireSwitchToLights(
              switchBox[0]!.id,
              lights.map((l) => l.id),
            )
          }
        >
          Wire this switch to {lights.length > 1 ? `these ${lights.length} lights` : 'the light'}
        </button>
      )}
      {switchBox.length >= 2 && (
        <button
          type="button"
          data-testid="wire-travellers"
          title="Select the switches in order from the feed to the light (Ctrl-click). The first and last are 3-way; 4-way switches go between."
          onClick={() =>
            app.wireTravellers(
              switchBox.map((s) => s.id),
              lights[0]?.id,
            )
          }
        >
          Wire these as a 3-way set{lights.length > 0 ? ' to the light' : ''}
        </button>
      )}
      <button type="button" data-testid="multi-group" onClick={() => app.groupSelection()}>
        Group them
      </button>
      <button type="button" data-testid="multi-delete" onClick={() => app.deleteSelection()}>
        Delete them
      </button>
    </div>
  );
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
        <p className="muted">
          Click something in the 3D view or the Project tab to see and change its details here. Hold
          Shift to pick several.
        </p>
        <p className="muted">{file ? `File: ${file.name}` : 'Not saved yet'}</p>
      </div>
    );
  if (items.length > 1)
    return (
      <div className="panel-body" data-testid="panel-properties">
        <h3>{items.length} items selected</h3>
        <MultiActions items={items} doc={doc} app={app} />
        <p className="muted">Select one thing to edit its properties.</p>
      </div>
    );
  const item = items[0]!;
  let body;
  if (item.kind === 'part' && doc.parts[item.id])
    body = <PartEditor part={doc.parts[item.id]!} doc={doc} app={app} />;
  else if (item.kind === 'assembly' && doc.assemblies[item.id])
    body = <AssemblyEditor assembly={doc.assemblies[item.id]!} doc={doc} app={app} />;
  else if (item.kind === 'annotation' && doc.annotations[item.id]?.kind === 'sketch')
    body = <SketchEditor annotation={doc.annotations[item.id]!} doc={doc} app={app} />;
  else if (item.kind === 'generatedPart')
    body = (
      <GeneratedPartEditor
        assemblyId={item.assemblyId}
        roleKey={item.roleKey}
        doc={doc}
        app={app}
      />
    );
  else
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
