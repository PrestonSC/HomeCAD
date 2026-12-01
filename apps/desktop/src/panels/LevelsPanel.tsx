import type { Level } from '@homecad/core';
import { useApp, useAppState } from '../app/app-context';
import { appIds } from '../app/project-session';
import { readLength, showLength } from './fields';
import { TextField } from './TextField';

/** The structures and their levels: choose the one to draw on, show or hide each, set its height, add and remove. */
export function LevelsPanel() {
  const app = useApp();
  const { doc, activeLevelId } = useAppState();
  const units = doc.settings;
  const structures = Object.values(doc.structures);
  const dispatch = (c: unknown): string | null => {
    const r = app.bus.dispatch(c as never);
    return r.ok ? null : r.error.message;
  };
  const addStructure = (): void => {
    const id = appIds();
    const levelId = appIds();
    const n = structures.length + 1;
    const r = app.bus.transaction('Add structure', (tx) => {
      tx.dispatch({
        type: 'structure.create',
        payload: {
          structure: {
            id,
            name: n === 1 ? 'House' : `Structure ${n}`,
            kind: 'house',
            phaseCreatedId: doc.settings.currentPhaseId,
            transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            levelIds: [],
          },
        },
      });
      tx.dispatch({
        type: 'level.create',
        payload: {
          level: {
            id: levelId,
            structureId: id,
            name: 'Main floor',
            elevation: 0,
            height: 2771.775,
            defaultWallHeight: 2466.975,
            phaseCreatedId: doc.settings.currentPhaseId,
          },
        },
      });
    });
    if (r.ok) app.setActiveLevel(levelId);
    else app.notify('error', r.error.message);
  };
  const addLevel = (structureId: string): void => {
    const s = doc.structures[structureId]!;
    const top = s.levelIds
      .map((id) => doc.levels[id]!)
      .sort((a, b) => b.elevation - a.elevation)[0];
    const id = appIds();
    const err = dispatch({
      type: 'level.create',
      payload: {
        level: {
          id,
          structureId,
          name: `Level ${s.levelIds.length + 1}`,
          elevation: top ? top.elevation + top.height + 304.8 : 0,
          height: top?.height ?? 2771.775,
          ...(top?.defaultWallHeight ? { defaultWallHeight: top.defaultWallHeight } : {}),
          phaseCreatedId: doc.settings.currentPhaseId,
        },
      },
    });
    if (err) app.notify('error', err);
    else app.setActiveLevel(id);
  };
  const remove = (l: Level): void => {
    const err = dispatch({ type: 'level.delete', payload: { id: l.id } });
    if (err) app.notify('error', err);
  };
  const lengthField = (
    l: Level,
    key: 'elevation' | 'height' | 'defaultWallHeight',
    label: string,
  ) => (
    <TextField
      label={label}
      value={l[key] === undefined ? '' : showLength(l[key]!, units)}
      testId={`level-${key}-${l.id}`}
      onCommit={(t) => {
        const v = readLength(t, units);
        if (!v.ok) return v.message;
        return dispatch({ type: 'level.update', payload: { id: l.id, patch: { [key]: v.mm } } });
      }}
    />
  );

  return (
    <details className="levels" data-testid="panel-levels" open>
      <summary>Levels</summary>
      {structures.length === 0 && (
        <p className="muted">
          No building yet. You do not need one: draw walls and floors straight on the ground, or
          select walls and use “Build a floor on top of these walls”. Add a building only when you
          want several stories.
        </p>
      )}
      {structures.map((s) => (
        <div key={s.id} className="structure" data-testid="structure">
          <strong>{s.name || s.kind}</strong>
          <ul className="level-list">
            {[...s.levelIds].reverse().map((id) => {
              const l = doc.levels[id];
              if (!l) return null;
              const active = id === activeLevelId;
              return (
                <li key={id} data-active={active} data-testid="level-row">
                  <button
                    type="button"
                    className="link"
                    aria-pressed={active}
                    data-testid="level-choose"
                    onClick={() => app.setActiveLevel(id)}
                  >
                    {active ? '▸ ' : ''}
                    {l.name || 'Level'} · {showLength(l.elevation, units)}
                  </button>{' '}
                  <button
                    type="button"
                    aria-label={l.hidden ? `Show ${l.name}` : `Hide ${l.name}`}
                    data-testid="level-eye"
                    onClick={() =>
                      dispatch({
                        type: 'level.update',
                        payload: { id, patch: { hidden: !l.hidden } },
                      })
                    }
                  >
                    {l.hidden ? 'Show' : 'Hide'}
                  </button>{' '}
                  <button
                    type="button"
                    aria-label={`Delete ${l.name}`}
                    data-testid="level-delete"
                    onClick={() => remove(l)}
                  >
                    ×
                  </button>
                  {active && (
                    <div className="level-edit">
                      <TextField
                        label="Name"
                        value={l.name ?? ''}
                        testId={`level-name-${id}`}
                        onCommit={(t) =>
                          t.trim()
                            ? dispatch({
                                type: 'level.update',
                                payload: { id, patch: { name: t.trim() } },
                              })
                            : 'A level needs a name'
                        }
                      />
                      {lengthField(l, 'elevation', 'Floor elevation')}
                      {lengthField(l, 'height', 'Floor to floor')}
                      {lengthField(l, 'defaultWallHeight', 'Wall height')}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <button type="button" data-testid="level-add" onClick={() => addLevel(s.id)}>
            Add level
          </button>
        </div>
      ))}
      <div className="button-row">
        <button type="button" data-testid="structure-add" onClick={addStructure}>
          Add building
        </button>
        <button
          type="button"
          disabled={activeLevelId === null}
          onClick={() => app.setActiveLevel(null)}
        >
          Draw on the ground
        </button>
      </div>
    </details>
  );
}
