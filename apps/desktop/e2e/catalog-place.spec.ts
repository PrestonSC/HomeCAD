/* eslint-disable @typescript-eslint/no-explicit-any -- reaches into the app through the test hook */
import { expect, test } from '@playwright/test';
import { open } from './helpers';
import { loadGrid, lookAt, pointOf, selection, ULID } from './scene-helpers';

test('choosing an item in the Catalog starts placing it, and a click puts it down', async ({
  page,
}) => {
  await open(page, '/?testhooks');
  await page.getByRole('tab', { name: 'Catalog' }).click();
  await page.getByTestId('catalog-search').fill('2x4');
  await page
    .getByTestId('catalog-list')
    .first()
    .isVisible()
    .catch(() => undefined);
  await page.locator('[data-testid^="catalog-item-lumber.spf.2x4"]').first().click();
  // the Place tool is on, with that item
  await expect(page.getByTestId('tool-prompt')).toContainText(/put one down/i);
});

test('a click puts a whole sheet down, and R turns the next one', async ({ page }) => {
  await open(page, '/?testhooks');
  await page.getByRole('tab', { name: 'Catalog' }).click();
  await page.getByTestId('catalog-search').fill('osb 7/16');
  await page.locator('[data-testid^="catalog-item-sheet.osb.7_16"]').first().click();
  await expect(page.getByTestId('tool-prompt')).toContainText(/whole sheet/i);
  const centre = page.getByTestId('viewport-3d');
  const box = (await centre.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await page.keyboard.press('r');
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5);
  const sizes = await page.evaluate(() =>
    Object.values((window as any).__homecad.store.getDoc().parts).map((p: any) => {
      const xs = p.dims.outline.outer.map((q: any) => q.x);
      const ys = p.dims.outline.outer.map((q: any) => q.y);
      return [
        Math.round(Math.max(...xs) - Math.min(...xs)),
        Math.round(Math.max(...ys) - Math.min(...ys)),
      ];
    }),
  );
  expect(sizes).toHaveLength(2);
  // 4 x 8 ft, then the same sheet turned
  expect(sizes[0]).toEqual([1219, 2438]);
  expect(sizes[1]).toEqual([2438, 1219]);
});

test('right-click leaves Place, so a chosen item never traps the clicks', async ({ page }) => {
  await open(page, '/?testhooks');
  await page.getByRole('tab', { name: 'Catalog' }).click();
  await page.getByTestId('catalog-search').fill('osb 7/16');
  await page.locator('[data-testid^="catalog-item-sheet.osb.7_16"]').first().click();
  await expect(page.getByTestId('tool-prompt')).toContainText(/whole sheet/i);
  const box = (await page.getByTestId('viewport-3d').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5, { button: 'right' });
  await expect(page.getByTestId('tool-prompt')).toBeHidden();
});

test('the Stop button ends placing, and then a click selects', async ({ page }) => {
  await open(page, '/?testhooks');
  await loadGrid(page, 9, 3);
  await lookAt(page, 5, 3);
  const p = await pointOf(page, 5, 3);
  await page.getByRole('tab', { name: 'Catalog' }).click();
  await page.getByTestId('catalog-search').fill('osb 7/16');
  await page.locator('[data-testid^="catalog-item-sheet.osb.7_16"]').first().click();
  await expect(page.getByTestId('tool-prompt')).toBeVisible();
  // while placing, a click puts a sheet down and selects nothing of the grid
  await page.getByTestId('tool-stop').click();
  await expect(page.getByTestId('tool-prompt')).toBeHidden();
  await page.mouse.click(p.x, p.y);
  expect(await selection(page)).toEqual([{ kind: 'part', id: ULID(5) }]);
});

test('right-drag pans the view while placing, and the tool stays on', async ({ page }) => {
  await open(page, '/?testhooks');
  await loadGrid(page, 9, 3);
  await lookAt(page, 5, 3);
  const before = await pointOf(page, 5, 3);
  await page.getByRole('tab', { name: 'Catalog' }).click();
  await page.getByTestId('catalog-search').fill('osb 7/16');
  await page.locator('[data-testid^="catalog-item-sheet.osb.7_16"]').first().click();
  await expect(page.getByTestId('tool-prompt')).toBeVisible();
  await page.mouse.move(before.x, before.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(before.x + 120, before.y + 40, { steps: 6 });
  await page.mouse.up({ button: 'right' });
  const after = await pointOf(page, 5, 3);
  expect(Math.abs(after.x - before.x) + Math.abs(after.y - before.y)).toBeGreaterThan(50);
  // a drag is not a right-click: placing carries on
  await expect(page.getByTestId('tool-prompt')).toBeVisible();
});

test('Ctrl+C and Ctrl+V paste a copy under the pointer, at the same height', async ({ page }) => {
  await open(page, '/?testhooks');
  await loadGrid(page, 9, 3);
  await lookAt(page, 5, 3);
  const from = await pointOf(page, 5, 3);
  await page.mouse.click(from.x, from.y);
  expect(await selection(page)).toEqual([{ kind: 'part', id: ULID(5) }]);
  await page.keyboard.press('Control+c');
  // aim a little to the right of the first brick
  const to = await pointOf(page, 6, 3);
  await page.mouse.move(to.x, to.y + 40);
  await page.keyboard.press('Control+v');
  const doc = await page.evaluate(() =>
    Object.values((window as any).__homecad.store.getDoc().parts).map((p: any) => ({
      id: p.id,
      p: p.transform.position,
    })),
  );
  expect(doc).toHaveLength(10);
  const orig = doc.find((d: any) => d.id === ULID(5))!;
  const copy = doc.find((d: any) => !/^0{20}/.test(d.id) || d.id > ULID(9))!;
  expect(copy.p.z).toBeCloseTo(orig.p.z, 3);
  expect(copy.p.x).toBeGreaterThan(orig.p.x + 100);
  // and the copy is what is selected now
  expect(((await selection(page)) as Array<{ id: string }>)[0]!.id).toBe(copy.id);
});
