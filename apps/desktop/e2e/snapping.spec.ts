import { expect, test, type Page } from '@playwright/test';
import { open, pickTool } from './helpers';
import { lookDown, screenAt } from './scene-helpers';

async function walls(page: Page): Promise<Array<{ length: number }>> {
  return page.evaluate(() =>
    Object.values(
      (
        window as unknown as {
          __homecad: {
            store: {
              getDoc(): {
                assemblies: Record<string, { type: string; params: { length: number } }>;
              };
            };
          };
        }
      ).__homecad.store.getDoc().assemblies,
    )
      .filter((a) => a.type === 'wall')
      .map((a) => ({ length: a.params.length })),
  );
}

test.describe('snapping', () => {
  test('grid, endpoints, midpoints and ortho are on the toolbar, and the grid sizes are inches and feet', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    for (const id of ['snap-grid', 'snap-endpoint', 'snap-midpoint', 'snap-ortho'])
      await expect(page.getByTestId(id)).toBeVisible();
    const sizes = await page.getByTestId('snap-grid-size').locator('option').allTextContents();
    expect(sizes).toEqual(['Auto', '1 in', '3 in', '6 in', '1 ft', '2 ft', '4 ft']);
  });

  test('with ortho and a 1 ft grid, a wall clicked roughly comes out straight and a whole number of feet long', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await page.getByTestId('snap-grid-size').selectOption({ label: '1 ft' });
    await page.getByTestId('snap-ortho').check();
    await pickTool(page, 'build-wall');
    await lookDown(page, 3000, 2000, 9000);
    const click = async (x: number, y: number): Promise<void> => {
      const p = await screenAt(page, x, y);
      await page.mouse.move(p.x, p.y);
      await page.mouse.click(p.x, p.y);
    };
    await click(0, 0);
    // a click that is neither on the line nor on a foot mark
    await click(3000 + 90, 140);
    await page.keyboard.press('Enter');
    const w = await walls(page);
    expect(w).toHaveLength(1);
    expect(Math.abs(w[0]!.length - Math.round(w[0]!.length / 304.8) * 304.8)).toBeLessThan(0.5);
    expect(w[0]!.length).toBeGreaterThan(2900);
  });

  test('turning the grid off lets a point land where it is clicked', async ({ page }) => {
    await open(page, '/?testhooks');
    await page.getByTestId('snap-grid').uncheck();
    await expect(page.getByTestId('snap-grid-size')).toBeDisabled();
    await page.getByTestId('snap-midpoint').uncheck();
    await page.getByTestId('snap-endpoint').uncheck();
    await pickTool(page, 'build-wall');
    await lookDown(page, 3000, 2000, 9000);
    const click = async (x: number, y: number): Promise<void> => {
      const p = await screenAt(page, x, y);
      await page.mouse.move(p.x, p.y);
      await page.mouse.click(p.x, p.y);
    };
    await click(0, 0);
    await click(3010, 0);
    await page.keyboard.press('Enter');
    const w = await walls(page);
    // not on a foot mark (3048) or a hundred (3000): about where it was clicked
    expect(Math.abs(w[0]!.length - 3010)).toBeLessThan(40);
    expect(Math.abs(w[0]!.length - Math.round(w[0]!.length / 304.8) * 304.8)).toBeGreaterThan(2);
  });
});
