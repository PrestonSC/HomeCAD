import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const vp = (page: Page) => page.getByTestId('viewport-3d');
const num = async (page: Page, attr: string): Promise<number> =>
  Number(await vp(page).getAttribute(attr));

async function centre(page: Page) {
  const b = (await vp(page).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, b };
}

test.describe('3D viewport', () => {
  test('starts in the isometric home view, perspective', async ({ page }) => {
    await open(page);
    await expect(vp(page)).toHaveAttribute('data-view', 'iso');
    await expect(vp(page)).toHaveAttribute('data-projection', 'perspective');
    await expect(vp(page).locator('canvas')).toBeVisible();
  });

  test('keys 1–6 and 0 switch the standard views', async ({ page }) => {
    await open(page);
    for (const [key, view] of [
      ['1', 'top'],
      ['2', 'front'],
      ['3', 'right'],
      ['4', 'back'],
      ['5', 'left'],
      ['6', 'bottom'],
      ['0', 'iso'],
    ] as const) {
      await page.keyboard.press(key);
      await expect(vp(page)).toHaveAttribute('data-view', view);
    }
  });

  test('the standard views are on the view cube and keys, not repeated in the View menu', async ({
    page,
  }) => {
    await open(page);
    await page.getByRole('menuitem', { name: 'View', exact: true }).click();
    await expect(
      page.getByRole('menu', { name: 'View' }).getByRole('menuitem', { name: /Front View/ }),
    ).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('2');
    await expect(vp(page)).toHaveAttribute('data-view', 'front');
  });

  test('O toggles orthographic', async ({ page }) => {
    await open(page);
    await page.keyboard.press('o');
    await expect(vp(page)).toHaveAttribute('data-projection', 'orthographic');
    await page.keyboard.press('o');
    await expect(vp(page)).toHaveAttribute('data-projection', 'perspective');
  });

  test('the wheel zooms toward the cursor', async ({ page }) => {
    await open(page);
    await page.keyboard.press('1');
    await page.keyboard.press('o');
    const { x, y } = await centre(page);
    const before = await num(page, 'data-distance');
    const t0 = await vp(page).getAttribute('data-target');
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -300);
    await expect.poll(() => num(page, 'data-distance')).toBeLessThan(before);
    // zooming at the exact centre keeps the target where it was
    const near = (a: string | null, b: string | null): boolean =>
      a!.split(',').every((v, i) => Math.abs(Number(v) - Number(b!.split(',')[i])) < 100);
    expect(near(await vp(page).getAttribute('data-target'), t0)).toBe(true);

    // zooming with the cursor off-centre moves the target toward the cursor
    await page.mouse.move(x + 200, y);
    await page.mouse.wheel(0, -300);
    await expect
      .poll(async () => Number((await vp(page).getAttribute('data-target'))!.split(',')[0]))
      .toBeGreaterThan(Number(t0!.split(',')[0]));
  });

  test('middle-drag orbits, shift+middle-drag pans, left-drag pans while selecting', async ({
    page,
  }) => {
    await open(page);
    const { x, y } = await centre(page);
    const yaw0 = await num(page, 'data-yaw');
    await page.mouse.move(x, y);
    const t00 = await vp(page).getAttribute('data-target');
    await page.mouse.down({ button: 'left' });
    await page.mouse.move(x + 80, y, { steps: 4 });
    await page.mouse.up({ button: 'left' });
    expect(await num(page, 'data-yaw')).toBe(yaw0); // it pans, it does not orbit
    expect(await vp(page).getAttribute('data-target')).not.toBe(t00);

    await page.mouse.move(x, y);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(x + 80, y, { steps: 4 });
    await page.mouse.up({ button: 'middle' });
    expect(await num(page, 'data-yaw')).not.toBe(yaw0);
    await expect(vp(page)).toHaveAttribute('data-view', 'custom');

    const t0 = await vp(page).getAttribute('data-target');
    await page.mouse.move(x, y);
    await page.keyboard.down('Shift');
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(x + 60, y + 30, { steps: 4 });
    await page.mouse.up({ button: 'middle' });
    await page.keyboard.up('Shift');
    expect(await vp(page).getAttribute('data-target')).not.toBe(t0);
  });

  test('clicking a view cube face turns the camera', async ({ page }) => {
    await open(page);
    await page.keyboard.press('2');
    await expect(vp(page)).toHaveAttribute('data-view', 'front');
    // nudge the camera off the Front view with the arrow keys, then click the cube to come back
    await vp(page).focus();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await expect(vp(page)).toHaveAttribute('data-view', 'custom');
    const { b } = await centre(page);
    // the cube is a 104 px square, 12 px in from the top-right corner
    await page.mouse.click(b.x + b.width - 12 - 52, b.y + 12 + 52);
    await expect(vp(page)).toHaveAttribute('data-view', 'front');
  });

  test('keys are ignored while typing, and the view is kept when switching tabs', async ({
    page,
  }) => {
    await open(page);
    await page.keyboard.press('3');
    await expect(vp(page)).toHaveAttribute('data-view', 'right');
    await page.keyboard.press('F2');
    await page.getByTestId('project-name-input').fill('x');
    await page.keyboard.press('Enter');
    await expect(vp(page)).toHaveAttribute('data-view', 'right');
    await page.keyboard.press('Control+2');
    await expect(vp(page)).toHaveCount(0);
    await page.keyboard.press('Control+1');
    await expect(vp(page)).toHaveAttribute('data-view', 'right');
  });

  test('camera keys do nothing on the Plan tab', async ({ page }) => {
    await open(page);
    await page.keyboard.press('Control+2');
    await page.keyboard.press('1');
    await page.keyboard.press('Control+1');
    await expect(vp(page)).toHaveAttribute('data-view', 'iso');
  });

  test('actually draws something (not a blank canvas)', async ({ page }) => {
    await open(page);
    await page.keyboard.press('1');
    await expect
      .poll(async () => {
        const png = await vp(page).screenshot();
        return new Set(Array.from(png.subarray(200, 4000))).size;
      })
      .toBeGreaterThan(20);
  });
});
