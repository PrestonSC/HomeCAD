import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';
import { loadGrid, pointOf, selection, ULID, vp } from './scene-helpers';

const pv = (page: Page) => page.getByTestId('viewport-plan');

const showPlan = async (page: Page): Promise<void> => {
  await page.getByRole('tab', { name: 'Plan', exact: true }).click();
  await expect(page.getByTestId('plan-panel')).toBeVisible();
  await expect(pv(page)).toHaveAttribute('data-mode', 'plan');
};

test.describe('plan view', () => {
  test('is a straight-down orthographic view with no cube', async ({ page }) => {
    await open(page, '/?testhooks');
    await showPlan(page);
    await expect(pv(page)).toHaveAttribute('data-view', 'top');
    await expect(pv(page)).toHaveAttribute('data-projection', 'orthographic');
    await expect(pv(page)).toHaveAttribute('data-pitch', '90.0');
  });

  test('cannot be orbited or turned into another view; pans and zooms', async ({ page }) => {
    await open(page, '/?testhooks');
    await showPlan(page);
    const box = (await pv(page).boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(x + 80, y + 40, { steps: 4 });
    await page.mouse.up({ button: 'middle' });
    await expect(pv(page)).toHaveAttribute('data-view', 'top'); // dragging panned, it did not orbit
    expect(await pv(page).getAttribute('data-target')).not.toBe('0,0,0');

    await page.keyboard.press('3'); // the standard-view keys only exist in 3D
    await page.keyboard.press('o');
    await expect(pv(page)).toHaveAttribute('data-view', 'top');
    await expect(pv(page)).toHaveAttribute('data-projection', 'orthographic');

    const d0 = Number(await pv(page).getAttribute('data-distance'));
    await page.mouse.wheel(0, -300);
    await expect
      .poll(async () => Number(await pv(page).getAttribute('data-distance')))
      .toBeLessThan(d0);
  });

  test('cuts the model at the level: what is above is neither drawn nor pickable', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await page.getByTestId('splitter-left').waitFor();
    // a house with one level at 0 (new project wizard), then bricks at the floor and 2 m up (above the 1.2 m cut)
    await page.keyboard.press('Control+n');
    await page.getByLabel(/House with one level/).check();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('project-name')).toBeVisible();
    await loadGrid(
      page,
      4,
      4,
      () => null,
      (i) => (i === 2 ? 2000 : 0),
    );
    await showPlan(page);
    await expect(pv(page)).toHaveAttribute('data-cut', '1200');
    await page.evaluate(() => {
      const b = (
        window as unknown as {
          __homecadView: { viewport: { focusOn(t: unknown, d: number): void } };
        }
      ).__homecadView;
      b.viewport.focusOn({ x: 450, y: 0, z: 0 }, 1800);
    });
    const low = await pointOf(page, 2, 4); // brick 2 is at the floor
    await page.mouse.click(low.x, low.y);
    expect(await selection(page)).toEqual([{ kind: 'part', id: ULID(2) }]);
    const high = await pointOf(page, 3, 4); // brick 3 is 2 m up
    await page.mouse.click(high.x, high.y);
    expect(await selection(page)).toEqual([]); // cut away: nothing there to hit
  });

  test('AC: the selection survives switching between 3D and Plan', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 4, 2);
    await page.evaluate((id) => {
      (
        window as unknown as { __homecad: { selection: { select(i: unknown): void } } }
      ).__homecad.selection.select([{ kind: 'part', id }]);
    }, ULID(2));
    await expect(vp(page)).toHaveAttribute('data-outlines', '1');
    await showPlan(page);
    await expect(pv(page)).toHaveAttribute('data-outlines', '1');
    expect(await selection(page)).toEqual([{ kind: 'part', id: ULID(2) }]);
    await page.getByRole('tab', { name: '3D', exact: true }).click();
    await expect(vp(page)).toHaveAttribute('data-mode', '3d');
    await expect(vp(page)).toHaveAttribute('data-outlines', '1');
    expect(await selection(page)).toEqual([{ kind: 'part', id: ULID(2) }]);
  });

  test('each tab remembers its own camera', async ({ page }) => {
    await open(page, '/?testhooks');
    await page.keyboard.press('3');
    await expect(vp(page)).toHaveAttribute('data-view', 'right');
    await showPlan(page);
    await page.mouse.move(400, 300);
    await page.mouse.wheel(0, -400);
    await page.getByRole('tab', { name: '3D', exact: true }).click();
    await expect(vp(page)).toHaveAttribute('data-view', 'right');
    await expect(vp(page)).toHaveAttribute('data-mode', '3d');
  });

  test('chooses the level to cut', async ({ page }) => {
    await open(page, '/?testhooks');
    await showPlan(page);
    await expect(page.getByTestId('plan-level')).toBeDisabled(); // a blank project has no levels yet
    await expect(pv(page)).toHaveAttribute('data-cut', '1200');
  });
});
