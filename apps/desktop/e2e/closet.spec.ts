/* eslint-disable @typescript-eslint/no-explicit-any -- these tests reach into the app through the test hook */
import { expect, test } from '@playwright/test';
import { open, pickTool } from './helpers';

test('an open doorway and a closet fitted behind it', async ({ page }) => {
  const type = async (text: string) => {
    await page.getByTestId('command-line').fill(text);
    await page.keyboard.press('Enter');
  };
  await open(page, '/?testhooks');
  await page.evaluate(() => {
    const t = (window as any).__homecadTools;
    t.setSnaps(new Set());
    t.setGrid(null);
  });
  await pickTool(page, 'build-wall');
  for (const pt of ['0,0', "16',0"]) await type(pt);
  await page.keyboard.press('Enter');
  await expect
    .poll(() => page.evaluate(() => (window as any).__homecad.parts().parts.length), {
      timeout: 15_000,
    })
    .toBeGreaterThan(40);
  await page.evaluate(() => {
    const v = (window as any).__homecadView.viewport;
    v.goTo('back', false);
    v.fit(undefined, false);
  });
  await page.waitForTimeout(600);
  const at = (x: number, z: number) =>
    page.evaluate((p) => (window as any).__homecadView.viewport.screenPointOf(p), {
      x: x * 25.4,
      y: 57.2,
      z: z * 25.4,
    });
  const of = (type: string) =>
    page.evaluate(
      (t) =>
        Object.values((window as any).__homecad.store.getDoc().assemblies).filter(
          (a: any) => a.type === t,
        ),
      type,
    );
  // an open doorway, six feet wide
  await pickTool(page, 'build-cased');
  const o = await at(100, 20);
  await page.mouse.move(o.x, o.y);
  await expect(page.getByTestId('viewport-3d')).toHaveAttribute('data-ghosts', '1');
  await expect(page.getByTestId('viewport-3d')).toHaveAttribute('data-ghost-label', /72 x 82 in/);
  await page.mouse.click(o.x, o.y);
  await expect.poll(async () => (await of('opening')).length).toBe(1);
  const opening: any = (await of('opening'))[0];
  expect(opening.params.kind).toBe('cased');
  expect(opening.params.roughWidth).toBeCloseTo(72 * 25.4, 0);
  expect(opening.params.sillHeight).toBe(0);
  // nothing counted as a door in it
  const noDoor = await page.evaluate(
    () =>
      !(window as any).__homecad
        .parts()
        .parts.some((p: any) => /#fixture$/.test(p.id) && /^door\./.test(p.catalogItemId)),
  );
  expect(noDoor).toBe(true);
  // a closet on the room side of the wall, with a rod and shelf
  await pickTool(page, 'build-closet');
  const c = await at(168, 20);
  await page.mouse.move(c.x, c.y);
  await expect(page.getByTestId('viewport-3d')).toHaveAttribute(
    'data-ghost-label',
    /Closet 72 x 24 in/,
  );
  await page.waitForTimeout(200);
  await page.mouse.click(c.x, c.y);
  await expect.poll(async () => (await of('closet')).length).toBe(1);
  const closet: any = (await of('closet'))[0];
  expect(closet.params.side).toBe('interior');
  expect(closet.params.width).toBeCloseTo(72 * 25.4, 0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as any).__homecad
          .parts()
          .parts.map((p: any) => p.catalogItemId)
          .filter((i: string) => i === 'closet.rod-72' || i === 'closet.wire-shelf-72')
          .sort(),
      ),
    )
    .toEqual(['closet.rod-72', 'closet.wire-shelf-72']);
});

test('the Problems tab ticks off build stages as a house comes together', async ({ page }) => {
  const type = async (text: string) => {
    await page.getByTestId('command-line').fill(text);
    await page.keyboard.press('Enter');
  };
  await open(page, '/?testhooks');
  await pickTool(page, 'build-wall');
  for (const pt of ['0,0', "16',0", "16',12'", "0,12'"]) await type(pt);
  await page.keyboard.press('Enter');
  await page.getByRole('tab', { name: /^Problems/ }).click();
  const stages = page.getByTestId('build-stages');
  await expect(stages).toBeVisible({ timeout: 15_000 });
  await expect(stages.locator('[data-stage="foundation"]')).toHaveAttribute('data-done', 'no');
  await expect(stages.locator('[data-stage="roof"]')).toHaveAttribute('data-done', 'no');
  await expect(stages).toContainText(/Build stages: \d+ of 10 done/);
});
