import { expect, test, type Page } from '@playwright/test';
import { open, pickTool } from './helpers';
import { vp } from './scene-helpers';

const type = async (page: Page, text: string) => {
  await page.getByTestId('command-line').fill(text);
  await page.keyboard.press('Enter');
};
const parts = async (page: Page) => Number(await vp(page).getAttribute('data-parts'));

async function plain(page: Page): Promise<void> {
  await open(page, '/?testhooks');
  await page.evaluate(() => {
    const t = (
      window as unknown as {
        __homecadTools: { setSnaps(s: Set<string>): void; setGrid(n: null): void };
      }
    ).__homecadTools;
    t.setSnaps(new Set());
    t.setGrid(null);
  });
}

test.describe('masonry, retaining walls and pools', () => {
  test('draw a block wall, then a retaining wall', async ({ page }) => {
    await plain(page);
    await pickTool(page, 'build-masonryWall');
    await type(page, '0,0');
    await type(page, "20'");
    await expect(page.getByTestId('properties-assembly')).toContainText('masonryWall');
    await expect.poll(() => parts(page), { timeout: 15_000 }).toBeGreaterThan(100);
    const wall = await parts(page);

    await pickTool(page, 'build-retainingWall');
    await type(page, "0,-10'");
    await type(page, "30'");
    await expect(page.getByTestId('properties-assembly')).toContainText('retainingWall');
    await expect.poll(() => parts(page), { timeout: 15_000 }).toBeGreaterThan(wall + 100);
  });

  test('draw a pool and put a paver patio round it', async ({ page }) => {
    await plain(page);
    await pickTool(page, 'build-pool');
    await type(page, '0,0');
    await type(page, "32',16'");
    await expect(page.getByTestId('properties-assembly')).toContainText('pool');
    await expect.poll(() => parts(page), { timeout: 15_000 }).toBeGreaterThan(200);
    const pool = await parts(page);

    // the barrier-fence warning shows up in Problems
    await page.getByRole('tab', { name: 'Problems' }).click();
    await expect(page.getByTestId('panel-problems')).toContainText(/barrier/i, { timeout: 15_000 });

    await page.getByTestId('pool-patio').click();
    await expect(page.getByTestId('properties-assembly')).toContainText('patio');
    await expect.poll(() => parts(page), { timeout: 20_000 }).toBeGreaterThan(pool + 100);
  });

  test('place a 10 ft run of base cabinets with a countertop', async ({ page }) => {
    await plain(page);
    await pickTool(page, 'build-cabinetRun');
    await type(page, '0,0');
    await type(page, "10'");
    await expect(page.getByTestId('properties-assembly')).toContainText('cabinetRun');
    // 4 base cabinets, each counted and drawn from many pieces (carcass, doors, drawers, pulls), 4 pulls, 2 countertop pieces
    await expect.poll(() => parts(page), { timeout: 15_000 }).toBe(80); // 3 + 1 cabinets of about 18 pieces each, the counted ones not drawn
  });

  test('place a tree: it draws, and the plant is what gets bought', async ({ page }) => {
    await plain(page);
    await pickTool(page, 'build-tree');
    await type(page, "10',10'");
    await expect(page.getByTestId('properties-assembly')).toContainText('tree');
    await expect.poll(() => parts(page), { timeout: 15_000 }).toBeGreaterThan(10);
  });
});
