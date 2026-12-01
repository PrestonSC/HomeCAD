import { describe, expect, it } from 'vitest';
import { computeBom } from '../workers/bom-compute';
import { AppController } from './app-controller';
import { appIds } from './project-session';
import { PhoneSync } from './phone-sync';
import { fakePlatform } from './test-platform';

function setup(opts: { signedIn?: boolean } = {}) {
  const p = fakePlatform();
  const app = new AppController(p.platform, { bomRunner: async (r) => computeBom(r) });
  const mem = new Map<string, string>();
  const published: Array<{
    name: string;
    project: string;
    prior?: string | undefined;
    lines: number;
  }> = [];
  let n = 0;
  const sync = new PhoneSync({
    store: app.store,
    bus: app.bus,
    runner: async (r) => computeBom(r),
    signedIn: async () => opts.signedIn ?? true,
    publish: async (i) => {
      published.push({
        name: i.name,
        project: i.projectName,
        prior: i.priorRemoteId,
        lines: i.list.lines.length,
      });
      return {
        ok: true,
        value: {
          remoteListId: '00000000-0000-4000-8000-00000000000' + (++n % 10),
          revision: published.length,
        },
      };
    },
    now: () => '2026-12-02T10:00:00.000Z',
    storage: { get: (k) => mem.get(k) ?? null, set: (k, v) => void mem.set(k, v) },
    debounceMs: 0,
  });
  return { app, sync, published, mem };
}

const addStud = (app: AppController, length: number): void => {
  const doc = app.store.getDoc();
  const r = app.bus.dispatch({
    type: 'part.create',
    payload: {
      part: {
        id: appIds(),
        phaseCreatedId: doc.phases.find((q) => q.kind === 'new')!.id,
        catalogItemId: 'lumber.spf.2x4',
        transform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
        dims: { kind: 'linear', length },
        ops: [],
      },
    },
  });
  if (!r.ok) throw new Error(r.error.message);
};

describe('automatic phone sync', () => {
  it('sends nothing for an empty project, then the list once there is something to buy', async () => {
    const { app, sync, published } = setup();
    await sync.run();
    expect(published).toHaveLength(0);
    addStud(app, 2400);
    await sync.run();
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({ name: 'Whole project', project: app.store.getDoc().name });
    expect(app.store.getDoc().sync.publishedLists['all']).toBeTruthy();
  });

  it('does not send a list again when it has not changed, and updates the same list when it has', async () => {
    const { app, sync, published } = setup();
    addStud(app, 2400);
    await sync.run();
    await sync.run();
    expect(published).toHaveLength(1);
    addStud(app, 1800);
    await sync.run();
    expect(published).toHaveLength(2);
    expect(published[1]!.prior).toBe('00000000-0000-4000-8000-000000000001');
  });

  it('waits to be signed in, does nothing when switched off, and remembers it was switched off', async () => {
    const out = setup({ signedIn: false });
    addStud(out.app, 2400);
    await out.sync.run();
    expect(out.published).toHaveLength(0);
    expect(out.sync.getSnapshot().status).toBe('signed-out');
    const { app, sync, published, mem } = setup();
    addStud(app, 2400);
    sync.setEnabled(false);
    await sync.run();
    expect(published).toHaveLength(0);
    expect(mem.get('homecad.phone-sync')).toBe('off');
  });

  it('reports a failure and keeps going', async () => {
    const { app, sync } = setup();
    const failing = new PhoneSync({
      store: app.store,
      bus: app.bus,
      runner: async (r) => computeBom(r),
      signedIn: async () => true,
      publish: async () => ({
        ok: false,
        message: 'Could not reach the server: check the connection',
      }),
      now: () => '2026-12-02T10:00:00.000Z',
      storage: { get: () => null, set: () => undefined },
      debounceMs: 0,
      retryMs: 1_000_000,
    });
    addStud(app, 2400);
    await failing.run();
    expect(failing.getSnapshot()).toMatchObject({ status: 'error' });
    failing.stop();
    sync.stop();
  });
});
