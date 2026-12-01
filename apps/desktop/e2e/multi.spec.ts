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
