import { createDefaultRegistry } from '@homecad/assemblies';
import type { Assembly, ProjectDocument } from '@homecad/core';
import { useMemo } from 'react';
import type { AppController } from '../app/app-controller';
import { readAngle, readLength, showLength } from './fields';
import {
  isAdvanced,
  leavesOf,
  pathLength,
  patchFor,
  rectOutline,
  rectSize,
  type Leaf,
} from './params-model';
import { TextField } from './TextField';

const registry = createDefaultRegistry();

/**
 * The parameters of an assembly, as a form built from the generator's own schema: edit one and the assembly is regenerated
 * (one undo step per edit). Shapes have their own editors: a rectangle gets a width and a depth.
 */
export function ParamsForm({
  assembly,
  doc,
  app,
}: {
  readonly assembly: Assembly;
  readonly doc: ProjectDocument;
  readonly app: AppController;
}) {
  const def = registry.get(assembly.type);
  const params = useMemo(() => {
    if (!def) return assembly.params;
    const r = def.paramsSchema.safeParse(assembly.params);
    return r.success ? (r.data as Record<string, unknown>) : assembly.params;
  }, [def, assembly.params]);
  const leaves = useMemo(() => (def ? leavesOf(def.paramsSchema, params) : []), [def, params]);
  const units = doc.settings;

  if (!def) return <p className="muted">There is no generator for {assembly.type} yet.</p>;

  // an edit starts from what the form shows (defaults included), so the first edit of a default writes the whole group
  const setFromShown = (path: readonly string[], value: unknown): string | null => {
    const r = app.bus.dispatch({
      type: 'assembly.updateParams',
      payload: { id: assembly.id, patch: patchFor(params as Record<string, unknown>, path, value) },
    });
    return r.ok ? null : r.error.message;
  };

  const rect = rectSize((params as Record<string, unknown>)['outline']);
  const path = (params as Record<string, unknown>)['path'];

  return (
    <div className="params-form" data-testid="params-form">
      <h4>Parameters</h4>
      {rect && (
        <>
          <TextField
            label="Width"
            value={showLength(rect.w, units)}
            testId="param-outline-width"
            onCommit={(t) => {
              const v = readLength(t, units);
              if (!v.ok) return v.message;
              return setFromShown(['outline'], rectOutline(rect.x0, rect.y0, v.mm, rect.h));
            }}
          />
          <TextField
            label="Depth"
            value={showLength(rect.h, units)}
            testId="param-outline-depth"
            onCommit={(t) => {
              const v = readLength(t, units);
              if (!v.ok) return v.message;
              return setFromShown(['outline'], rectOutline(rect.x0, rect.y0, rect.w, v.mm));
            }}
          />
        </>
      )}
      {Array.isArray(path) && (
        <p className="muted" data-testid="param-path-length">
          Path: {path.length} points, {showLength(pathLength(path), units)} long
        </p>
      )}
      {leaves
        .filter((l) => !isAdvanced(l))
        .map((leaf) => (
          <LeafField key={leaf.path.join('.')} leaf={leaf} units={units} onSet={setFromShown} />
        ))}
      {leaves.some(isAdvanced) && (
        <details className="params-advanced" data-testid="params-advanced">
          <summary>Advanced: how the ends join</summary>
          {leaves.filter(isAdvanced).map((leaf) => (
            <LeafField key={leaf.path.join('.')} leaf={leaf} units={units} onSet={setFromShown} />
          ))}
        </details>
      )}
    </div>
  );
}

function LeafField({
  leaf,
  units,
  onSet,
}: {
  readonly leaf: Leaf;
  readonly units: ProjectDocument['settings'];
  readonly onSet: (path: readonly string[], value: unknown) => string | null;
}) {
  const id = leaf.path.join('.');
  const testId = `param-${id}`;
  switch (leaf.kind) {
    case 'length':
      return (
        <TextField
          label={leaf.label}
          value={typeof leaf.value === 'number' ? showLength(leaf.value, units) : ''}
          testId={testId}
          onCommit={(t) => {
            const v = readLength(t, units);
            return v.ok ? onSet(leaf.path, v.mm) : v.message;
          }}
        />
      );
    case 'angle':
      return (
        <TextField
          label={`${leaf.label} (°)`}
          value={
            typeof leaf.value === 'number'
              ? String(Math.round(((leaf.value * 180) / Math.PI) * 1000) / 1000)
              : ''
          }
          testId={testId}
          onCommit={(t) => {
            const v = readAngle(t);
            return v.ok ? onSet(leaf.path, (v.deg * Math.PI) / 180) : v.message;
          }}
        />
      );
    case 'number':
      return (
        <TextField
          label={leaf.label}
          value={String(leaf.value ?? '')}
          testId={testId}
          onCommit={(t) => {
            const n = Number(t);
            return t.trim() !== '' && Number.isFinite(n) ? onSet(leaf.path, n) : 'Enter a number';
          }}
        />
      );
    case 'color': {
      const v =
        typeof leaf.value === 'string' && /^#[0-9a-fA-F]{6}$/.test(leaf.value)
          ? leaf.value
          : '#808080';
      return (
        <div className="field field-color">
          <label htmlFor={testId}>{leaf.label}</label>
          <input
            id={testId}
            type="color"
            data-testid={testId}
            value={v}
            onChange={(e) => onSet(leaf.path, e.target.value)}
          />
          <span className="muted">{v}</span>
        </div>
      );
    }
    case 'text':
    case 'item':
      return (
        <TextField
          label={leaf.label}
          value={leaf.value == null ? '' : String(leaf.value)}
          testId={testId}
          onCommit={(t) => {
            const v = t.trim();
            // `auto` or a number for the unions that allow both
            const asNumber = Number(v);
            return onSet(leaf.path, v !== '' && Number.isFinite(asNumber) ? asNumber : v);
          }}
        />
      );
    case 'bool':
      return (
        <label className="field field-check">
          <input
            type="checkbox"
            checked={leaf.value === true}
            data-testid={testId}
            onChange={(e) => onSet(leaf.path, e.target.checked)}
          />
          {leaf.label}
        </label>
      );
    case 'select':
      return (
        <div className="field">
          <label htmlFor={testId}>{leaf.label}</label>
          <select
            id={testId}
            data-testid={testId}
            value={String(leaf.value ?? '')}
            onChange={(e) => onSet(leaf.path, e.target.value)}
          >
            {(leaf.options ?? []).map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
      );
  }
}
