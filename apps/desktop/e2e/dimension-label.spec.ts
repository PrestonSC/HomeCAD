import { expect, test } from '@playwright/test';
import { open, pickTool } from './helpers';

test('drawing a wall shows its length, and Tab goes to typing the length', async ({ page }) => {
  await open(page, '/?testhooks');
  await pickTool(page, 'build-wall');
  await page.getByTestId('command-line').fill('0,0');
  await page.keyboard.press('Enter');
  const box = (await page.getByTestId('viewport-3d').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 4 });
  await expect(page.getByTestId('dim-label')).toBeVisible();
  await expect(page.getByTestId('dim-label')).toHaveText(/\d/);
  // Tab from the view goes to the entry box, and a typed length finishes the segment
  await page.getByTestId('viewport-3d').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('command-line')).toBeFocused();
  await page.keyboard.type("10'");
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter'); // an empty entry finishes the wall
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          Object.values(
            (
              window as unknown as {
                __homecad: { store: { getDoc(): { assemblies: Record<string, unknown> } } };
              }
            ).__homecad.store.getDoc().assemblies,
          ).length,
      ),
    )
    .toBeGreaterThan(0);
});
