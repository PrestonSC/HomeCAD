/* eslint-disable @typescript-eslint/no-explicit-any -- these tests reach into the app through the test hook */
import { expect, test, type Page } from '@playwright/test';
import { drag, open, pickTool } from './helpers';
import { loadGrid, lookAt, pointOf, ULID } from './scene-helpers';

const selected = (page: Page) =>
  page.evaluate(() => (window as any).__homecad.selection.selection.items.length as number);

test.describe('selecting and acting on several things', () => {
  test('Shift-click and Ctrl-click in the 3D view add to the selection', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 9, 3);
    await lookAt(page, 5, 3);
    const a = await pointOf(page, 5, 3);
    const b = await pointOf(page, 6, 3);
    await page.mouse.click(a.x, a.y);
    expect(await selected(page)).toBe(1);
    await page.keyboard.down('Shift');
    await page.mouse.click(b.x, b.y);
    await page.keyboard.up('Shift');
    expect(await selected(page)).toBe(2);
    // Shift-click again takes one out
    await page.keyboard.down('Shift');
    await page.mouse.click(b.x, b.y);
    await page.keyboard.up('Shift');
    expect(await selected(page)).toBe(1);
    await page.keyboard.down('Control');
    await page.mouse.click(b.x, b.y);
    await page.keyboard.up('Control');
    expect(await selected(page)).toBe(2);
  });

  test('Shift-click selects several walls in the 3D view', async ({ page }) => {
    const type = async (text: string) => {
      await page.getByTestId('command-line').fill(text);
      await page.keyboard.press('Enter');
    };
    await open(page, '/?testhooks');
    await pickTool(page, 'build-wall');
    for (const pt of ['0,0', "12',0", "12',10'", "0,10'", '0,0']) await type(pt);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await page.evaluate(() => {
      const v = (window as any).__homecadView.viewport;
      v.goTo('iso', false);
    });
    await page.waitForTimeout(500);
    const at = (x: number, y: number, z: number) =>
      page.evaluate((w) => (window as any).__homecadView.viewport.screenPointOf(w), {
        x,
        y,
        z,
      }) as Promise<{ x: number; y: number }>;
    const a = await at(1829, 0, 1200);
    const b = await at(3658, 1524, 1200);
    await page.mouse.click(a.x, a.y);
    expect(await selected(page)).toBe(1);
    await page.keyboard.down('Shift');
    await page.mouse.click(b.x, b.y);
    await page.keyboard.up('Shift');
    expect(await selected(page)).toBe(2);
  });

  test('the right-click menu goes away on Esc, a click elsewhere, or a new selection', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 4, 2);
    const menu = page.getByTestId('context-menu');
    const row = (n: number) => page.getByTestId(`tree-part:${ULID(n)}`);
    await row(1).click({ button: 'right' });
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await row(1).click({ button: 'right' });
    await expect(menu).toBeVisible();
    await page.getByTestId('panel-properties').click();
    await expect(menu).toBeHidden();
    await row(1).click({ button: 'right' });
    await expect(menu).toBeVisible();
    await row(2).click();
    await expect(menu).toBeHidden();
  });

  test('deleting a group keeps what was in it', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 4, 2);
    const ids = [ULID(1), ULID(2)];
    await page.evaluate((ids) => {
      const app = (window as any).__homecad;
      app.selection.select(
        ids.map((id: string) => ({ kind: 'part', id })),
        'replace',
      );
      app.groupSelection();
    }, ids);
    const groupId = await page.evaluate(
      () => Object.keys((window as any).__homecad.store.getDoc().groups)[0]!,
    );
    await page.getByTestId(`tree-group:${groupId}`).click({ button: 'right' });
    await page.getByTestId('context-delete').click();
    const r = await page.evaluate(() => {
      const d = (window as any).__homecad.store.getDoc();
      return { groups: Object.keys(d.groups).length, parts: Object.keys(d.parts).length };
    });
    expect(r).toEqual({ groups: 0, parts: 4 });
    await page.keyboard.press('Control+z');
    expect(
      await page.evaluate(
        () => Object.keys((window as any).__homecad.store.getDoc().groups).length,
      ),
    ).toBe(1);
  });

  test('with several walls selected, Properties offers one floor over all of them', async ({
    page,
  }) => {
    const type = async (text: string) => {
      await page.getByTestId('command-line').fill(text);
      await page.keyboard.press('Enter');
    };
    await open(page, '/?testhooks');
    await pickTool(page, 'build-wall');
    for (const pt of ['0,0', "12',0", "12',10'", "0,10'", '0,0']) await type(pt);
    await page.keyboard.press('Escape');
    const walls = await page.evaluate(() =>
      Object.values((window as any).__homecad.store.getDoc().assemblies)
        .filter((a: any) => a.type === 'wall')
        .map((a: any) => a.id as string),
    );
    expect(walls).toHaveLength(4);
    await page.evaluate((ids) => {
      (window as any).__homecad.selection.select(
        ids.map((id: string) => ({ kind: 'assembly', id })),
        'replace',
      );
    }, walls);
    await expect(page.getByTestId('floor-on-walls')).toContainText('4 walls');
    await page.getByTestId('floor-on-walls').click();
    const floors = await page.evaluate(() =>
      Object.values((window as any).__homecad.store.getDoc().assemblies).filter(
        (a: any) => a.type === 'floor',
      ),
    );
    expect(floors).toHaveLength(1);
    expect((floors[0] as any).params.outline.outer).toHaveLength(4);
  });

  test('"Inside this object" strips a wall back to its framing, and brings the layers back', async ({
    page,
  }) => {
    const type = async (text: string) => {
      await page.getByTestId('command-line').fill(text);
      await page.keyboard.press('Enter');
    };
    await open(page, '/?testhooks');
    await pickTool(page, 'build-wall');
    for (const pt of ['0,0', "12',0"]) await type(pt);
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    const wallId = await page.evaluate(
      () =>
        Object.values((window as any).__homecad.store.getDoc().assemblies).find(
          (a: any) => a.type === 'wall',
        ) && (Object.values((window as any).__homecad.store.getDoc().assemblies)[0] as any).id,
    );
    await page.evaluate((id) => {
      (window as any).__homecad.selection.select([{ kind: 'assembly', id }], 'replace');
    }, wallId);
    const inside = page.getByTestId('inside-object');
    await expect(inside).toBeVisible();
    const drawn = async () =>
      Number(await page.getByTestId('viewport-3d').getAttribute('data-parts'));
    await expect.poll(drawn, { timeout: 15_000 }).toBeGreaterThan(20);
    const all = await drawn();
    await page.getByTestId('inside-only-framing').click();
    await expect.poll(drawn).toBeLessThan(all);
    const framing = await drawn();
    expect(framing).toBeGreaterThan(5);
    await page.getByTestId('inside-show-all').click();
    await expect.poll(drawn).toBe(all);
    // screws and nails for just this wall
    await page.getByTestId('inside-fasteners').check();
    await expect.poll(drawn).toBeGreaterThan(all);
  });

  test('an outlet box clicked onto a wall lands beside a stud, and the drywall is cut for it', async ({
    page,
  }) => {
    const type = async (text: string) => {
      await page.getByTestId('command-line').fill(text);
      await page.keyboard.press('Enter');
    };
    await open(page, '/?testhooks');
    await page.evaluate(() => {
      const t = (window as any).__homecadTools;
      t.setSnaps(new Set());
      t.setGrid(null);
    });
    await pickTool(page, 'build-wall');
    for (const pt of ['0,0', "12',0"]) await type(pt);
    await page.keyboard.press('Enter');
    await expect
      .poll(() => page.evaluate(() => (window as any).__homecad.parts().parts.length), {
        timeout: 15_000,
      })
      .toBeGreaterThan(40);
    await page.evaluate(() => {
      const v = (window as any).__homecadView.viewport;
      v.goTo('back', false);
      v.fit(undefined, false);
    });
    await page.waitForTimeout(600);
    await pickTool(page, 'build-wallBox');
    // a point on the room-side face of the wall, 100 in along and 20 in up (not on a stud)
    const at = await page.evaluate((p) => (window as any).__homecadView.viewport.screenPointOf(p), {
      x: 100 * 25.4,
      y: 57.2,
      z: 20 * 25.4,
    });
    // a ghost of the box follows the cursor over the wall before anything is clicked
    await page.mouse.move(at.x, at.y);
    await expect(page.getByTestId('viewport-3d')).toHaveAttribute('data-ghosts', '1');
    await expect(page.getByTestId('viewport-3d')).toHaveAttribute(
      'data-ghost-label',
      /Beside a stud, 18 in up/,
    );
    await page.mouse.click(at.x, at.y);
    const boxes = () =>
      page.evaluate(() =>
        Object.values((window as any).__homecad.store.getDoc().assemblies).filter(
          (a: any) => a.type === 'wallBox',
        ),
      );
    await expect.poll(async () => (await boxes()).length).toBe(1);
    const b: any = (await boxes())[0];
    expect(b.params.side).toBe('interior');
    expect(b.params.height).toBeCloseTo(18 * 25.4, 0); // 20 in is within 3 in of the standard 18 in
    // the box edge is against a stud edge: studs are 1.5 in thick at 16 in centres
    const half = 57.15 / 2;
    const edges = [b.params.offset - half, b.params.offset + half];
    const stud = (e: number) => {
      const k = Math.round(e / (16 * 25.4));
      return (
        Math.abs(e - (k * 16 * 25.4 + 19.05)) < 0.6 || Math.abs(e - (k * 16 * 25.4 - 19.05)) < 0.6
      );
    };
    expect(edges.some(stud)).toBe(true);
    // the drywall (layer 2) has a hole for it
    const holes = await page.evaluate(
      () =>
        (window as any).__homecad
          .parts()
          .parts.filter(
            (p: any) => /#layer:2\/sheet\//.test(p.id) && p.dims.outline?.holes?.length > 0,
          ).length,
    );
    expect(holes).toBe(1);
    // a 2-gang box is wider: it moves to stay beside the stud
    await page.getByTestId('wallbox-item').selectOption('electrical.box.new-work-2gang');
    await expect
      .poll(async () => ((await boxes())[0] as any).params.item)
      .toBe('electrical.box.new-work-2gang');
    const two: any = (await boxes())[0];
    const e2 = [two.params.offset - 50.8, two.params.offset + 50.8];
    expect(e2.some(stud)).toBe(true);
    // none of the wall's studs is inside it
    for (let k = 0; k < 10; k++) {
      const x0 = k * 16 * 25.4 - 19.05;
      const x1 = k * 16 * 25.4 + 19.05;
      expect(e2[0]! >= x1 - 0.6 || e2[1]! <= x0 + 0.6).toBe(true);
    }
  });

  test('shift-clicking rows in the Project tab selects the rows, not their text', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 6, 3);
    await page.getByTestId(`tree-part:${ULID(1)}`).click();
    await page.getByTestId(`tree-part:${ULID(4)}`).click({ modifiers: ['Shift'] });
    expect(await selected(page)).toBeGreaterThan(1);
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');
  });

  test('a 15 A outlet on a 20 A breaker is an error, a 20 A outlet on a 15 A breaker only information', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await page.evaluate(() => {
      const t = (window as any).__homecadTools;
      t.setSnaps(new Set());
      t.setGrid(null);
    });
    const type = async (text: string) => {
      await page.getByTestId('command-line').fill(text);
      await page.keyboard.press('Enter');
    };
    await pickTool(page, 'build-wall');
    for (const pt of ['0,0', "12',0"]) await type(pt);
    await page.keyboard.press('Enter');
    await expect
      .poll(() => page.evaluate(() => (window as any).__homecad.parts().parts.length), {
        timeout: 15_000,
      })
      .toBeGreaterThan(40);
    const ids = await page.evaluate(() => {
      const app = (window as any).__homecad;
      const doc = app.store.getDoc();
      const wall = (Object.values(doc.assemblies)[0] as any).id;
      const id = (n: number) => String(700 + n).padStart(26, '0');
      const base = {
        typeVersion: 1,
        phaseCreatedId: doc.settings.currentPhaseId,
        relations: [],
        overrides: {},
      };
      const id0 = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
      const make = (a: any) => {
        const r = app.bus.dispatch({
          type: 'assembly.create',
          payload: { assembly: { ...base, ...a } },
        });
        if (!r.ok) throw new Error(r.error.message);
      };
      make({
        id: id(1),
        type: 'fixture',
        name: 'Panel',
        host: { kind: 'site' },
        placement: id0,
        params: { kind: 'panel' },
      });
      make({
        id: id(2),
        type: 'wallBox',
        name: 'Kitchen outlet',
        host: { kind: 'assembly', assemblyId: wall },
        placement: id0,
        params: {
          item: 'electrical.box.new-work-1gang',
          offset: 800,
          height: 457.2,
          devices: [{ kind: 'duplex', amps: 15 }],
        },
      });
      make({
        id: id(3),
        type: 'cableRun',
        name: 'Cable',
        host: { kind: 'site' },
        placement: id0,
        params: {
          system: 'power',
          cable: 'electrical.wire.nm-b-12-2',
          from: id(1),
          to: id(2),
          breakerAmps: 20,
          points: [],
        },
      });
      return { box: id(2), run: id(3) };
    });
    const codes = () =>
      page.evaluate(() =>
        (window as any).__homecad
          .parts()
          .diagnostics.filter((d: any) => /^CIRCUIT_/.test(d.code))
          .map((d: any) => `${d.severity}:${d.code}`),
      );
    await expect.poll(codes).toEqual(['error:CIRCUIT_RECEPTACLE_UNDERRATED']);
    // choosing a 20 A receptacle in the box's editor clears it
    await page.evaluate(
      (id) => (window as any).__homecad.selection.select([{ kind: 'assembly', id }], 'replace'),
      ids.box,
    );
    await page.getByTestId('wallbox-device-0').selectOption('duplex20');
    await expect.poll(codes).toEqual([]);
    // the breaker comes down to 15 A: the 20 A receptacle is now only information, and the 12/2 cable is more than needed
    await page.evaluate(
      (id) => (window as any).__homecad.selection.select([{ kind: 'assembly', id }], 'replace'),
      ids.run,
    );
    await expect(page.getByTestId('cable-editor')).toBeVisible();
    await expect(page.getByTestId('cable-chip')).toContainText('yellow jacket');
    await page.getByTestId('cable-breaker').selectOption('15');
    await expect
      .poll(codes)
      .toEqual(['info:CIRCUIT_RECEPTACLE_OVERRATED', 'info:CIRCUIT_CABLE_OVERSIZED']);
    // a 14/2 (white) cable on a 20 A breaker shows its own error right in the editor
    await page.getByTestId('cable-item').selectOption('electrical.wire.nm-b-14-2');
    await page.getByTestId('cable-breaker').selectOption('20');
    await expect(page.getByTestId('cable-error')).toContainText('14/2 (white jacket)');
  });

  test('Move works in 3D: Z holds it to up and down, and the mouse height sets how far', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 4, 2);
    await lookAt(page, 2, 2);
    const part = () =>
      page.evaluate(
        (id) => (window as any).__homecad.store.getDoc().parts[id].transform.position,
        ULID(2),
      );
    const before = await part();
    await page.evaluate(
      (id) => (window as any).__homecad.selection.select([{ kind: 'part', id }], 'replace'),
      ULID(2),
    );
    await page.evaluate(() => (window as any).__homecadTools.activate('move'));
    const start = await pointOf(page, 2, 2);
    await page.mouse.click(start.x, start.y);
    await page.keyboard.press('z');
    // the camera looks straight down for lookAt, so tip it to the side to see height
    await page.evaluate(() => {
      const v = (window as any).__homecadView.viewport;
      v.goTo('front', false);
      v.focusOn({ x: 300, y: 0, z: 400 }, 2500);
    });
    await page.waitForTimeout(400);
    const up = await page.evaluate((id) => {
      const doc = (window as any).__homecad.store.getDoc();
      const p = doc.parts[id].transform.position;
      return (window as any).__homecadView.viewport.screenPointOf({ x: p.x, y: p.y, z: p.z + 800 });
    }, ULID(2));
    await page.mouse.move(up.x, up.y);
    await page.waitForTimeout(200);
    await page.mouse.click(up.x, up.y);
    await expect
      .poll(async () => (await part()).z, { timeout: 5000 })
      .toBeGreaterThan(before.z + 500);
    const after = await part();
    expect(Math.abs(after.x - before.x)).toBeLessThan(5);
    expect(Math.abs(after.y - before.y)).toBeLessThan(5);
    // one undo puts it back
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await part()).z).toBeCloseTo(before.z, 1);
  });

  test('ceiling lights: a box lands beside a joist, a recessed light stays off the joists, and the drywall is cut', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await page.evaluate(() => {
      const t = (window as any).__homecadTools;
      t.setSnaps(new Set());
      t.setGrid(null);
    });
    await page.evaluate(() => {
      const app = (window as any).__homecad;
      const doc = app.store.getDoc();
      const base = {
        typeVersion: 1,
        phaseCreatedId: doc.settings.currentPhaseId,
        relations: [],
        overrides: {},
        host: { kind: 'site' },
      };
      const rot = { x: 0, y: 0, z: 0, w: 1 };
      const outer = [
        { x: 0, y: 0 },
        { x: 4300, y: 0 },
        { x: 4300, y: 3600 },
        { x: 0, y: 3600 },
      ];
      const make = (a: any) => {
        const r = app.bus.dispatch({
          type: 'assembly.create',
          payload: { assembly: { ...base, ...a } },
        });
        if (!r.ok) throw new Error(r.error.message);
      };
      // a ceiling at 8 ft, and a floor above it whose joists (2x10, 16 in, running along y) rest on that plane
      make({
        id: String(600).padStart(26, '0'),
        type: 'ceiling',
        name: 'Ceiling',
        placement: { position: { x: 0, y: 0, z: 2438 }, rotation: rot },
        params: { outline: { outer } },
      });
      make({
        id: String(601).padStart(26, '0'),
        type: 'floor',
        name: 'Floor above',
        placement: { position: { x: 0, y: 0, z: 2438 + 235 + 19 }, rotation: rot },
        params: { outline: { outer } },
      });
    });
    await expect
      .poll(() => page.evaluate(() => (window as any).__homecad.parts().parts.length), {
        timeout: 15_000,
      })
      .toBeGreaterThan(20);
    await page.evaluate(() => {
      const v = (window as any).__homecadView.viewport;
      v.goTo('bottom', false);
      v.fit(undefined, false);
    });
    await page.waitForTimeout(500);
    await pickTool(page, 'build-ceilingMount');
    // a point on the underside of the ceiling, between joists (joists are at 0, 406.4, 812.8… along x)
    const under = (x: number, y: number) =>
      page.evaluate((p) => (window as any).__homecadView.viewport.screenPointOf(p), {
        x,
        y,
        z: 2438 - 15.9,
      });
    const a = await under(1700, 1500);
    await page.mouse.move(a.x, a.y);
    await expect(page.getByTestId('viewport-3d')).toHaveAttribute('data-ghosts', '1');
    await expect(page.getByTestId('viewport-3d')).toHaveAttribute(
      'data-ghost-label',
      /beside a joist/,
    );
    await page.mouse.click(a.x, a.y);
    const lights = () =>
      page.evaluate(() =>
        Object.values((window as any).__homecad.store.getDoc().assemblies).filter(
          (x: any) => x.type === 'ceilingFixture',
        ),
      );
    await expect.poll(async () => (await lights()).length).toBe(1);
    const box: any = (await lights())[0];
    expect(box.params.kind).toBe('flush');
    expect(['+x', '-x']).toContain(box.params.joist);
    // the box edge is against a joist's side (read the joists the floor really made)
    const joistEdges: Array<[number, number]> = await page.evaluate(() =>
      (window as any).__homecad
        .parts()
        .parts.filter((p: any) => /#joists\/\d/.test(p.id) && p.bbox.max.x - p.bbox.min.x < 60)
        .map((p: any) => [p.bbox.min.x, p.bbox.max.x]),
    );
    expect(joistEdges.length).toBeGreaterThan(5);
    const against = (x: number) =>
      joistEdges.some(([a, b]) => Math.abs(x - a) < 1 || Math.abs(x - b) < 1);
    expect(against(box.params.x - 50) || against(box.params.x + 50)).toBe(true);
    // a recessed light clicked on a joist is moved into the bay beside it
    await page.keyboard.press('Escape');
    await pickTool(page, 'build-ceilingRecessed');
    const onJoist = await under((joistEdges[6]![0] + joistEdges[6]![1]) / 2, 800);
    await page.mouse.click(onJoist.x, onJoist.y);
    await expect.poll(async () => (await lights()).length).toBe(2);
    const rec: any = (await lights()).find((x: any) => x.params.kind === 'recessed');
    expect(rec).toBeTruthy();
    const r = 79.5;
    for (const [x0, x1] of joistEdges)
      expect(rec.params.x + r <= x0 + 0.6 || rec.params.x - r >= x1 - 0.6).toBe(true);
    // and the ceiling's drywall has a hole for each
    const holes = await page.evaluate(
      () =>
        (window as any).__homecad
          .parts()
          .parts.filter((p: any) => /#drywall\//.test(p.id) && p.dims.outline?.holes?.length > 0)
          .length,
    );
    expect(holes).toBeGreaterThanOrEqual(1);
    // a grid of recessed lights for the whole ceiling, 4 ft apart and off the joists
    await page.evaluate(() =>
      (window as any).__homecad.selection.select(
        [{ kind: 'assembly', id: String(600).padStart(26, '0') }],
        'replace',
      ),
    );
    await page.getByTestId('recessed-layout').click();
    await expect.poll(async () => (await lights()).length).toBeGreaterThan(5);
    const grid: any[] = (await lights()).filter((x: any) => x.params.kind === 'recessed');
    expect(grid.length).toBeGreaterThanOrEqual(6);
    for (const g of grid.slice(2))
      for (const [x0, x1] of joistEdges)
        expect(g.params.x + r <= x0 + 0.6 || g.params.x - r >= x1 - 0.6).toBe(true);
  });

  test('a switch wired to a light: one click, in the cable the breaker needs, and the light stops being flagged', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    const ids = await page.evaluate(() => {
      const app = (window as any).__homecad;
      const doc = app.store.getDoc();
      const id = (n: number) => String(500 + n).padStart(26, '0');
      const base = {
        typeVersion: 1,
        phaseCreatedId: doc.settings.currentPhaseId,
        relations: [],
        overrides: {},
      };
      const id0 = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
      const make = (a: any) => {
        const r = app.bus.dispatch({
          type: 'assembly.create',
          payload: { assembly: { ...base, ...a } },
        });
        if (!r.ok) throw new Error(r.error.message);
      };
      make({
        id: id(1),
        type: 'fixture',
        name: 'Panel',
        host: { kind: 'site' },
        placement: id0,
        params: { kind: 'panel' },
      });
      make({
        id: id(3),
        type: 'fixture',
        name: 'Hall light',
        host: { kind: 'site' },
        placement: { ...id0, position: { x: 2000, y: 1000, z: 2438 } },
        params: { kind: 'ceilingLight' },
      });
      return { panel: id(1), light: id(3) };
    });
    // a wall and a switch box on it, fed from the panel on a 20 A breaker
    const type = async (text: string) => {
      await page.getByTestId('command-line').fill(text);
      await page.keyboard.press('Enter');
    };
    await pickTool(page, 'build-wall');
    for (const pt of ['0,0', "12',0"]) await type(pt);
    await page.keyboard.press('Enter');
    await expect
      .poll(() => page.evaluate(() => (window as any).__homecad.parts().parts.length), {
        timeout: 15_000,
      })
      .toBeGreaterThan(40);
    const box = await page.evaluate((panel) => {
      const app = (window as any).__homecad;
      const doc = app.store.getDoc();
      const wall = Object.values(doc.assemblies).find((a: any) => a.type === 'wall') as any;
      const boxId = String(502).padStart(26, '0');
      const id0 = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
      const base = {
        typeVersion: 1,
        phaseCreatedId: doc.settings.currentPhaseId,
        relations: [],
        overrides: {},
      };
      for (const a of [
        {
          id: boxId,
          type: 'wallBox',
          name: 'Hall switch',
          host: { kind: 'assembly', assemblyId: wall.id },
          placement: id0,
          params: {
            item: 'electrical.box.new-work-1gang',
            offset: 800,
            height: 1220,
            devices: [{ kind: 'switch', amps: 15 }],
          },
        },
        {
          id: String(504).padStart(26, '0'),
          type: 'cableRun',
          name: 'Feed',
          host: { kind: 'site' },
          placement: id0,
          params: {
            system: 'power',
            cable: 'electrical.wire.nm-b-12-2',
            from: panel,
            to: boxId,
            breakerAmps: 20,
            points: [],
          },
        },
      ]) {
        const r = app.bus.dispatch({
          type: 'assembly.create',
          payload: { assembly: { ...base, ...a } },
        });
        if (!r.ok) throw new Error(r.error.message);
      }
      return boxId;
    }, ids.panel);
    const codes = () =>
      page.evaluate(() =>
        (window as any).__homecad
          .parts()
          .diagnostics.filter((d: any) => /^(LIGHT_NO_SWITCH|SWITCH_NO_LOAD)/.test(d.code))
          .map((d: any) => d.code),
      );
    await expect.poll(codes).toEqual(['SWITCH_NO_LOAD']);
    await page.evaluate(
      ([a, b]) =>
        (window as any).__homecad.selection.select(
          [a, b].map((id) => ({ kind: 'assembly', id })),
          'replace',
        ),
      [box, ids.light],
    );
    await page.getByTestId('wire-switch').click();
    // the cable is 12/2 (yellow) because the circuit is 20 A, and nothing is flagged any more
    const leg: any = await page.evaluate(() =>
      Object.values((window as any).__homecad.store.getDoc().assemblies).find(
        (a: any) => a.name === 'Switch leg 1',
      ),
    );
    expect(leg.params.cable).toBe('electrical.wire.nm-b-12-2');
    expect(leg.params.from).toBe(box);
    expect(leg.params.to).toBe(ids.light);
    await expect.poll(codes).toEqual([]);
    // the switch says what it controls
    await page.evaluate(
      (id) => (window as any).__homecad.selection.select([{ kind: 'assembly', id }], 'replace'),
      box,
    );
    await expect(page.getByTestId('switch-links')).toContainText('Controls: Hall light');
  });

  test('the Render tab stays inside its area when the bottom drawer is dragged up', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 850 });
    await open(page, '/?testhooks');
    await loadGrid(page, 9, 3);
    await page.getByRole('tab', { name: 'Render' }).click();
    await page.keyboard.press('Control+J');
    await drag(page, 'splitter-bottom', 0, -300);
    const a = (await page.getByTestId('render-panel').boundingBox())!;
    const d = (await page.getByTestId('drawer').boundingBox())!;
    expect(a.y + a.height).toBeLessThanOrEqual(d.y + 1);
  });
});
