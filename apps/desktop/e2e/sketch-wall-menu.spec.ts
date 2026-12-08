import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('right-clicking a sketch line offers walls of different kinds and thicknesses', async ({
  page,
}) => {
  await open(page, '/?testhooks');
  await page.getByRole('tab', { name: 'Sketch', exact: true }).click();
  const view = page.getByTestId('viewport-plan');
  await expect(view).toBeVisible();
  const box = (await view.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx - 150, cy);
  await page.mouse.click(cx - 150, cy);
  await page.mouse.move(cx + 150, cy);
  await page.mouse.click(cx + 150, cy);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(view).toHaveAttribute('data-sketch-lines', /[1-9]/);
  await page.mouse.click(cx, cy + 200, { button: 'right' });
  await expect(page.getByTestId('context-menu')).toHaveCount(0);
  // the line snapped to the grid: aim at where it really is
  const on = await page.evaluate(() => {
    const v = (
      window as unknown as {
        __homecadView: {
          viewport: {
            screenPointOf: (p: { x: number; y: number; z: number }) => { x: number; y: number };
          };
        };
      }
    ).__homecadView.viewport;
    return v.screenPointOf({ x: 0, y: 0, z: 0 });
  });
  await page.mouse.click(on.x, on.y, { button: 'right' });
  const menu = page.getByTestId('context-menu');
  await expect(menu).toBeVisible();
  await expect(menu).toContainText('Build a wall on this line');
  await menu.getByTestId('context-sketch.wall.block-12').click();
  await expect(page.getByText('Masonry wall 1').first()).toBeVisible();
});
