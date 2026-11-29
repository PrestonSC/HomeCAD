import { describe, expect, it } from 'vitest';
import { computeBom } from '../workers/bom-compute';
import { AppController } from './app-controller';
import { appIds } from './project-session';
import { fakePlatform } from './test-platform';

const runner = async (req: Parameters<typeof computeBom>[0]) => computeBom(req);

function setup() {
  const p = fakePlatform();
  const app = new AppController(p.platform, { bomRunner: runner });
  return { app, ...p };
}

const addStud = (app: AppController, length: number): string => {
  const doc = app.store.getDoc();
  const id = appIds();
  const r = app.bus.dispatch({
    type: 'part.create',
    payload: {
      part: {
        id,
        phaseCreatedId: doc.phases.find((p) => p.kind === 'new')!.id,
        catalogItemId: 'lumber.spf.2x4',
        transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
        dims: { kind: 'linear', length },
        ops: [],
      },
    },
  });
  if (!r.ok) throw new Error(r.error.message);
  return id;
};

describe('the material list controller', () => {
  it('builds the list, and rebuilds it when the document changes', async () => {
    const { app } = setup();
    const bom = app.bom;
    bom.start();
    expect((await bom.refresh()).built?.list.lines).toEqual([]);
    addStud(app, 1000);
    const s = await bom.refresh();
    expect(s.status).toBe('ready');
    expect(s.built!.list.lines.length).toBeGreaterThan(0);
    bom.stop();
  });

  it('applies a waste override and a pinned variant', async () => {
    const { app } = setup();
    const bom = app.bom;
    bom.start();
    for (let i = 0; i < 10; i++) addStud(app, 2430);
    const before = (await bom.refresh()).built!.list.lines.reduce((s, l) => s + l.quantity, 0);
    const key = (await bom.refresh()).built!.list.lines[0]!.lineKey;
    bom.setWaste(key, 0);
    const none = (await bom.refresh()).built!.list.lines.find((l) => l.lineKey === key)!;
    expect(none.waste).toBe(0);
    expect(none.quantity).toBe(none.netQuantity);
    bom.setWaste(key, undefined);
    expect((await bom.refresh()).built!.list.lines.reduce((s, l) => s + l.quantity, 0)).toBe(
      before,
    );
    bom.pin('lumber.spf.2x4', '12ft');
    const pinned = (await bom.refresh()).built!.list.lines.map((l) => l.variantId);
    expect(new Set(pinned)).toEqual(new Set(['12ft']));
    bom.stop();
  });

  it('follows the selection when the scope is the selection', async () => {
    const { app } = setup();
    const bom = app.bom;
    bom.start();
    const a = addStud(app, 1000);
    addStud(app, 1000);
    bom.choose({ kind: 'selection' });
    app.selection.select([{ kind: 'part', id: a }], 'replace');
    const s = await bom.refresh();
    expect(s.built!.list.lines.reduce((n, l) => n + l.netQuantity, 0)).toBe(1);
    expect(s.scope.include).toEqual({ kind: 'selection', partIds: [a] });
    bom.stop();
  });

  it('keeps a saved scope in the file, and a new project with it round-trips through the command bus', async () => {
    const { app } = setup();
    const bom = app.bom;
    const scope = {
      ...bom.scope(),
      id: appIds(),
      name: 'Everything',
      groupBy: 'department' as const,
    };
    expect(app.bus.dispatch({ type: 'scope.create', payload: { scope } }).ok).toBe(true);
    bom.choose({ kind: 'saved', id: scope.id });
    expect(bom.scope()).toEqual(scope);
    app.bus.undo();
    expect(app.store.getDoc().materialScopes[scope.id]).toBeUndefined();
  });

  it('exports through the platform', async () => {
    const { app, calls } = setup();
    expect(await app.exportFile(new Uint8Array([1]), 'x.csv', 'text/csv')).toBe(true);
    expect(calls.some((c) => c.startsWith('exportFile'))).toBe(true);
    expect(app.getSnapshot().notice?.text).toContain('x.csv');
  });
});
