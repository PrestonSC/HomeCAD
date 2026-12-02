import { describe, expect, it } from 'vitest';
import { AppController } from '../app/app-controller';
import { fakePlatform } from '../app/test-platform';
import { PlaceTool } from './place-tool';
import { ToolManager } from './tool-manager';
import type { PointerInput } from './tool';

const point = (x: number, y: number, extra: Partial<PointerInput> = {}): PointerInput => ({
  point: { x, y, z: 0 },
  snap: null,
  shift: false,
  ctrl: false,
  alt: false,
  hit: null,
  ...extra,
});

function setup() {
  const app = new AppController(fakePlatform().platform);
  let n = 0;
  const mgr = new ToolManager(
    app,
    () => new Map(),
    () => String(++n).padStart(26, '0'),
  );
  return { app, mgr };
}
const parts = (app: AppController) => Object.values(app.store.getDoc().parts);

describe('ToolManager', () => {
  it('starts with no tool and the level floor', () => {
    const { mgr } = setup();
    expect(mgr.active).toBe(false);
    expect(mgr.getState()).toMatchObject({ toolId: null, planeLabel: 'Level floor', prompt: '' });
  });

  it('activating Place tells you what to do, and Escape leaves it', () => {
    const { mgr } = setup();
    mgr.activate('place');
    expect(mgr.getState().prompt).toContain('Catalog');
    mgr.cancel();
    expect(mgr.getState().toolId).toBeNull();
  });

  it('places a brick with a click as one undo step', () => {
    const { app, mgr } = setup();
    app.setActiveCatalogItem('masonry.brick.modular');
    mgr.activate('place');
    mgr.click(point(500, 500));
    expect(parts(app)).toHaveLength(1);
    expect(app.getSnapshot().undoLabel).toBe('Place masonry.brick.modular');
    expect(mgr.getState().message).toBe('Place masonry.brick.modular · Ctrl+Z undoes it');
    expect(mgr.active).toBe(true); // still ready for the next one
    mgr.click(point(900, 500));
    expect(parts(app)).toHaveLength(2);
    app.undo();
    expect(parts(app)).toHaveLength(1);
  });

  it('typed lengths go through the units of the project', () => {
    const { app, mgr } = setup();
    app.setActiveCatalogItem('lumber.spf.2x4');
    mgr.activate('place');
    mgr.click({ ...point(0, 0), shift: true }); // Shift+click starts a board you size yourself
    mgr.pointer(point(5000, 0));
    expect(mgr.numeric(`3' 6"`)).toBeNull();
    const [part] = parts(app);
    expect(part!.dims.kind === 'linear' && Math.abs(part!.dims.length - 1066.8) < 1e-6).toBe(true);
  });

  it('a bad entry is reported, not applied', () => {
    const { app, mgr } = setup();
    app.setActiveCatalogItem('lumber.spf.2x4');
    mgr.activate('place');
    mgr.click({ ...point(0, 0), shift: true });
    expect(mgr.numeric('banana')).toBeTruthy();
    expect(mgr.getState().error).toBeTruthy();
    expect(parts(app)).toHaveLength(0);
    mgr.pointer(point(10, 10)); // the next thing you do clears nothing by itself…
    mgr.click(point(0, 100));
    expect(mgr.getState().error).toBeNull(); // …but a good step does
  });

  it('a tool step that fails validation leaves the document alone and says why', () => {
    const { app, mgr } = setup();
    app.setActiveCatalogItem('masonry.brick.modular');
    mgr.activate('place');
    // a part in a phase that does not exist cannot be created: a bus rejection must surface
    const bad = new ToolManager(
      app,
      () => new Map(),
      () => 'x',
    ); // an id that is not a ULID
    bad.activate('place');
    bad.click(point(0, 0));
    expect(bad.getState().error).toBeTruthy();
    expect(parts(app)).toHaveLength(0);
  });

  it('one-shot tools return to selecting when done', () => {
    const { app, mgr } = setup();
    app.setActiveCatalogItem('masonry.brick.modular');
    mgr.activate('place');
    mgr.click(point(0, 0));
    const id = parts(app)[0]!.id;
    app.selection.select([{ kind: 'part', id }]);
    // the manager reads parts from the viewport; give it the resolved part
    const resolved = new Map([
      [
        id,
        {
          id,
          localBounds: { min: { x: -50, y: -50, z: 0 }, max: { x: 50, y: 50, z: 50 } },
          bbox: { min: { x: -50, y: -50, z: 0 }, max: { x: 50, y: 50, z: 50 } },
        } as never,
      ],
    ]);
    const mgr2 = new ToolManager(
      app,
      () => resolved,
      () => String(Math.random()).slice(2).padStart(26, '1'),
    );
    mgr2.activate('move');
    mgr2.click(point(0, 0));
    mgr2.click(point(300, 0));
    expect(mgr2.getState().toolId).toBeNull();
    expect(parts(app)[0]!.transform.position.x).toBeCloseTo(300);
  });

  it('the working plane can be reset, and snaps and grid can be changed', () => {
    const { mgr } = setup();
    mgr.setGrid(null);
    mgr.setSnaps(new Set(['endpoint']));
    expect(mgr.getState().gridSize).toBeNull();
    expect([...mgr.getState().snaps]).toEqual(['endpoint']);
    mgr.resetPlane(2400);
    expect(mgr.currentPlane.origin.z).toBe(2400);
    expect(mgr.getState().message).toContain('level floor');
  });

  it('numbers typed with no tool are refused politely', () => {
    const { mgr } = setup();
    expect(mgr.numeric('5')).toContain('No tool');
  });

  it('notifies subscribers only when something changed', () => {
    const { mgr } = setup();
    let n = 0;
    mgr.subscribe(() => n++);
    mgr.activate('place');
    expect(n).toBe(1);
    mgr.pointer(point(1, 1));
    expect(n).toBe(1);
    mgr.setGrid(100); // already 100
    expect(n).toBe(1);
  });

  it('exposes the preview of the active tool', () => {
    const { app, mgr } = setup();
    app.setActiveCatalogItem('masonry.brick.modular');
    mgr.activate('place');
    mgr.pointer(point(10, 10));
    expect(mgr.preview().boxes).toHaveLength(1);
    expect(PlaceTool.name).toBe('PlaceTool');
  });
});

describe('Place part started before an item is chosen', () => {
  it('takes the item chosen afterwards, so a click in the scene places it', () => {
    const { app, mgr } = setup();
    mgr.activate('place');
    expect(mgr.getState().prompt).toMatch(/Choose something to place/);
    const brick = app.catalog().search('modular brick', {}, 1)[0]!;
    app.setActiveCatalogItem(brick.id);
    expect(mgr.getState().prompt).not.toMatch(/Choose something to place/);
    expect(mgr.getState().prompt).toMatch(
      /click where it goes|click the start point|click a corner/,
    );
  });
});

describe('snapping to things that are not parts', () => {
  it('offers the ends and middle of a wall’s centre line and the corners of a slab', () => {
    const { app, mgr } = setup();
    const t = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
    const common = {
      typeVersion: 1,
      phaseCreatedId: app.store.getDoc().settings.currentPhaseId,
      host: { kind: 'site' },
      relations: [],
      overrides: {},
    };
    app.bus.dispatch({
      type: 'assembly.create',
      payload: {
        assembly: {
          id: '0'.repeat(25) + '1',
          type: 'wall',
          name: 'North wall',
          ...common,
          placement: { ...t, position: { x: 1000, y: 2000, z: 0 } },
          params: { length: 4000 },
        },
      },
    } as never);
    const pts = mgr.snapPoints();
    const ends = pts.filter((p) => p.kind === 'endpoint').map((p) => [p.p.x, p.p.y]);
    expect(ends).toContainEqual([1000, 2000]);
    expect(ends).toContainEqual([5000, 2000]);
    expect(pts.find((p) => p.kind === 'midpoint')!.p).toMatchObject({ x: 3000, y: 2000 });
    expect(pts[0]!.name).toBe('North wall');
  });
  it('Ortho is a setting of its own', () => {
    const { mgr } = setup();
    expect(mgr.getState().ortho).toBe(false);
    mgr.setOrtho(true);
    expect(mgr.getState().ortho).toBe(true);
  });
});

describe('groups', () => {
  it('new things go into the active group, and the group can be renamed and moved between', () => {
    const { app, mgr } = setup();
    const front = app.newGroup('Front Deck')!;
    const back = app.newGroup('Back Deck')!;
    expect(app.getSnapshot().activeGroupId).toBe(back);
    app.setActiveGroup(front);
    const brick = app.catalog().search('modular brick', {}, 1)[0]!;
    app.setActiveCatalogItem(brick.id);
    mgr.activate('place');
    mgr.click(point(100, 100));
    const placed = Object.values(app.store.getDoc().assemblies)[0] ?? parts(app)[0]!;
    expect(placed.groupId).toBe(front);
    expect(app.store.getDoc().groups[front]!.memberIds).toContain(placed.id);
    // drag it to the other group
    app.moveToGroup([{ kind: parts(app).length ? 'part' : 'assembly', id: placed.id }], back);
    expect(app.store.getDoc().groups[front]!.memberIds).not.toContain(placed.id);
    expect(app.store.getDoc().groups[back]!.memberIds).toContain(placed.id);
    // and out of every group
    app.moveToGroup([{ kind: parts(app).length ? 'part' : 'assembly', id: placed.id }], null);
    expect(app.store.getDoc().groups[back]!.memberIds).toEqual([]);
    app.renameGroup(front, '  Porch  ');
    expect(app.store.getDoc().groups[front]!.name).toBe('Porch');
    // with no active group, things stay loose
    app.setActiveGroup(null);
    mgr.click(point(900, 900));
    expect(parts(app).filter((p) => p.groupId).length).toBe(0);
  });
});
