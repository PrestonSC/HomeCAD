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
