import { expect, test } from '@playwright/test';
import { open } from './helpers';
import { loadGrid, lookAt, pointOf, selection, ULID, vp } from './scene-helpers';

test.describe('picking and selection', () => {
  test('clicking a part selects it; empty space clears', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 9, 3);
    await expect(vp(page)).toHaveAttribute('data-parts', '9');
    await lookAt(page, 5, 3);
    const p = await pointOf(page, 5, 3);
    await page.mouse.click(p.x, p.y);
    expect(await selection(page)).toEqual([{ kind: 'part', id: ULID(5) }]);
    await expect(vp(page)).toHaveAttribute('data-outlines', '1');

    const box = (await vp(page).boundingBox())!;
    await page.mouse.click(box.x + 6, box.y + 6); // the corner of the canvas: no brick there, whatever the layout
    expect(await selection(page)).toEqual([]);
    await expect(vp(page)).toHaveAttribute('data-outlines', '0');
  });

  test('shift-click adds and removes; Escape clears', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 9, 3);
    await lookAt(page, 5, 3);
    const a = await pointOf(page, 5, 3);
    const b = await pointOf(page, 6, 3);
    await page.mouse.click(a.x, a.y);
    await page.keyboard.down('Shift');
    await page.mouse.click(b.x, b.y);
    expect(await selection(page)).toHaveLength(2);
    await page.mouse.click(b.x, b.y);
    await page.keyboard.up('Shift');
    expect(await selection(page)).toEqual([{ kind: 'part', id: ULID(5) }]);
    await page.keyboard.press('Escape');
    expect(await selection(page)).toEqual([]);
  });

  test('hovering outlines the part under the cursor without selecting it', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 9, 3);
    await lookAt(page, 5, 3);
    const p = await pointOf(page, 5, 3);
    await page.mouse.move(p.x - 40, p.y - 200);
    await page.mouse.move(p.x, p.y);
    await expect(vp(page)).toHaveAttribute('data-hover', ULID(5));
    await expect(vp(page)).toHaveAttribute('data-outlines', '1');
    expect(await selection(page)).toEqual([]);
    await page.mouse.move(p.x, p.y - 250);
    await expect(vp(page)).toHaveAttribute('data-hover', '');
    await expect(vp(page)).toHaveAttribute('data-outlines', '0');
  });

  test('click selects the assembly; Tab drills into the part under the cursor, Shift+Tab goes back', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    // bricks 1–4 belong to one wall, 5–9 are loose
    await loadGrid(page, 9, 3, (i) => (i < 4 ? 1 : null));
    await lookAt(page, 2, 3);
    const p = await pointOf(page, 2, 3);
    await page.mouse.click(p.x, p.y);
    expect(await selection(page)).toEqual([{ kind: 'assembly', id: ULID(900001) }]);
    await expect(vp(page)).toHaveAttribute('data-outlines', '4'); // the whole wall

    await page.keyboard.press('Tab');
    expect(await selection(page)).toEqual([{ kind: 'part', id: ULID(2) }]);
    // the cursor is still over the wall, so its hover outline shows too; move away to see only the selection
    await page.mouse.move(p.x, p.y - 250);
    await expect(vp(page)).toHaveAttribute('data-outlines', '1');

    await page.keyboard.press('Shift+Tab');
    expect(await selection(page)).toEqual([{ kind: 'assembly', id: ULID(900001) }]);
  });

  test('AC: click picks the right instance among 50,000 parts', async ({ page }) => {
    test.setTimeout(180_000);
    await open(page, '/?testhooks');
    const cols = 250;
    await loadGrid(page, 50_000, cols);
    await expect(vp(page)).toHaveAttribute('data-parts', '50000', { timeout: 60_000 });
    await expect(vp(page)).toHaveAttribute('data-batches', '1');
    for (const n of [1, 31_337, 49_999, 25_000]) {
      await lookAt(page, n, cols);
      const p = await pointOf(page, n, cols);
      await page.mouse.click(p.x, p.y);
      expect(await selection(page), `brick ${n}`).toEqual([{ kind: 'part', id: ULID(n) }]);
    }
    // a neighbour is a different part
    await lookAt(page, 31_337, cols);
    const next = await pointOf(page, 31_338, cols);
    await page.mouse.click(next.x, next.y);
    expect(await selection(page)).toEqual([{ kind: 'part', id: ULID(31_338) }]);
  });

  test('dragging to orbit does not select', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 9, 3);
    await lookAt(page, 5, 3);
    const p = await pointOf(page, 5, 3);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(p.x + 30, p.y, { steps: 3 });
    await page.mouse.up({ button: 'middle' });
    expect(await selection(page)).toEqual([]);
  });
});
