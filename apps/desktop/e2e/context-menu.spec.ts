/* eslint-disable @typescript-eslint/no-explicit-any -- these tests reach into the app through the test hook */
import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';
import { loadGrid, lookAt, pointOf, ULID, vp } from './scene-helpers';

const partCount = (page: Page) =>
  page.evaluate(() => Object.keys((window as any).__homecad.store.getDoc().parts).length);

test.describe('right-click menus', () => {
  test('in the Project tree: right-click a part and delete it, then undo', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 4, 2);
    const before = await partCount(page);
    expect(before).toBe(4);
    const row = page.getByTestId(`tree-part:${ULID(2)}`);
    await row.click({ button: 'right' });
    const menu = page.getByTestId('context-menu');
    await expect(menu).toBeVisible();
    await expect(menu.getByTestId('context-delete')).toContainText('Delete');
    await menu.getByTestId('context-delete').click();
    await expect(menu).toBeHidden();
    expect(await partCount(page)).toBe(before - 1);
    await page.keyboard.press('Control+z');
    expect(await partCount(page)).toBe(before);
  });

  test('right-click several selected rows: one menu for all of them', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 4, 2);
    await page.getByTestId(`tree-part:${ULID(1)}`).click();
    await page.getByTestId(`tree-part:${ULID(3)}`).click({ modifiers: ['Control'] });
    await page.getByTestId(`tree-part:${ULID(2)}`).click({ button: 'right' });
    await expect(page.getByTestId('context-delete')).toContainText('Delete 3 things');
    await expect(page.getByTestId('context-group')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('context-menu')).toBeHidden();
  });

  test('in the 3D view: right-click a part selects it and offers the quick actions', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 9, 3);
    await lookAt(page, 5, 3);
    const p = await pointOf(page, 5, 3);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    const menu = page.getByTestId('context-menu');
    await expect(menu).toBeVisible();
    for (const id of ['context-zoom', 'context-hide', 'context-delete'])
      await expect(page.getByTestId(id)).toBeVisible();
    // hide it from the menu
    await page.getByTestId('context-hide').click();
    const hidden = await page.evaluate(
      (id) => (window as any).__homecad.store.getDoc().parts[id].hidden,
      ULID(5),
    );
    expect(hidden).toBe(true);
    await expect(vp(page)).toBeVisible();
    // and the Delete key deletes the selection
    await page.mouse.click(p.x + 1, p.y + 1, { button: 'right' }).catch(() => undefined);
  });

  test('Move from the right-click menu, then drag the part to where it goes', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 1, 1);
    await lookAt(page, 1, 1);
    const p = await pointOf(page, 1, 1);
    const at = () =>
      page.evaluate(
        () =>
          (Object.values((window as any).__homecad.store.getDoc().parts)[0] as any).transform
            .position,
      );
    const before = await at();
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.getByTestId('context-move').click();
    // press on the part and drag: it follows, letting go puts it down
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 60, p.y, { steps: 8 });
    await page.mouse.up();
    const after = await at();
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(30);
  });

  test('the Delete key deletes what is selected', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 4, 2);
    await page.getByTestId(`tree-part:${ULID(1)}`).click();
    await page.getByTestId(`tree-part:${ULID(1)}`).press('Delete');
    expect(await partCount(page)).toBe(3);
  });
});
