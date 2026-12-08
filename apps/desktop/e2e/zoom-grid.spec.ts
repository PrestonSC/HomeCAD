import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('the Plan view keeps zooming in, and the grid keeps getting finer', async ({ page }) => {
  await open(page, '/?testhooks');
  await page.getByRole('tab', { name: 'Plan', exact: true }).click();
  const plan = page.getByTestId('viewport-plan');
  await expect(plan).toBeVisible();
  const box = (await plan.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const distance = () =>
    page.evaluate(
      () =>
        (window as unknown as { __homecadView: { viewport: { state: { distance: number } } } })
          .__homecadView.viewport.state.distance,
    );
  const start = await distance();
  for (let i = 0; i < 60; i++) await page.mouse.wheel(0, -300);
  await expect.poll(distance).toBeLessThan(1);
  expect(await distance()).toBeLessThan(start / 1000);
  await page.screenshot({ path: process.env['ZOOM_SHOT'] ?? 'test-results/zoom-grid.png' });
  // and back out again
  for (let i = 0; i < 80; i++) await page.mouse.wheel(0, 300);
  await expect.poll(distance).toBeGreaterThan(start);
});

test('the 3D view keeps going when you zoom in, even with nothing in front of it', async ({
  page,
}) => {
  await open(page, '/?testhooks');
  const view = page.getByTestId('viewport-3d');
  await expect(view).toBeVisible();
  const box = (await view.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const target = () =>
    page.evaluate(() => {
      const s = (
        window as unknown as {
          __homecadView: { viewport: { state: { target: { x: number; y: number; z: number } } } };
        }
      ).__homecadView.viewport.state;
      return s.target;
    });
  const start = await target();
  for (let i = 0; i < 80; i++) await page.mouse.wheel(0, -300);
  await expect
    .poll(async () => {
      const t = await target();
      return Math.hypot(t.x - start.x, t.y - start.y, t.z - start.z);
    })
    .toBeGreaterThan(1000);
});
