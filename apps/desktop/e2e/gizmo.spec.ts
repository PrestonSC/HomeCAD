/* eslint-disable @typescript-eslint/no-explicit-any -- these tests reach into the app through the test hook */
import { expect, test } from '@playwright/test';
import { open } from './helpers';
import { loadGrid, lookAt, pointOf, vp } from './scene-helpers';

test('dragging the arrow of a selected part moves it along that axis', async ({ page }) => {
  await open(page, '/?testhooks');
  await loadGrid(page, 1, 1);
  await lookAt(page, 1, 1);
  const p = await pointOf(page, 1, 1);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(200);
  const doc0 = await page.evaluate(() => {
    const d = (window as any).__homecad.store.getDoc();
    return Object.values(d.parts)[0] as any;
  });
  const info = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="viewport-3d"]') as HTMLElement;
    return { distance: Number(el.dataset['distance']), gizmo: el.dataset['ghosts'] };
  });
  // the middle of the part, then the tip of the arrow along x
  const len = Math.max(info.distance * 0.12, 100);
  const centre = await page.evaluate(
    (w) => (window as any).__homecadView.viewport.screenPointOf(w),
    { x: doc0.transform.position.x, y: doc0.transform.position.y, z: 50 },
  );
  const tip = await page.evaluate((w) => (window as any).__homecadView.viewport.screenPointOf(w), {
    x: doc0.transform.position.x + len,
    y: doc0.transform.position.y,
    z: 50,
  });
  // (the point is already in page coordinates)
  const sx = tip.x;
  const sy = tip.y;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 40, sy, { steps: 6 });
  expect(await vp(page).getAttribute('data-gizmo')).toBe('dragging');
  await page.mouse.up();
  const doc1 = await page.evaluate(
    () => Object.values((window as any).__homecad.store.getDoc().parts)[0] as any,
  );
  // 40 px at this zoom is about 100 mm (the part is 1.5 m from the camera)
  const moved = doc1.transform.position.x - doc0.transform.position.x;
  expect(moved).toBeGreaterThan(30);
  expect(moved).toBeLessThan(200);
  expect(doc1.transform.position.y).toBeCloseTo(doc0.transform.position.y, 3);
  expect(centre).toBeTruthy();
});
