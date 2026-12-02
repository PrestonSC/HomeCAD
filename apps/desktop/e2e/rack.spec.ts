/* eslint-disable @typescript-eslint/no-explicit-any -- these tests reach into the app through the test hook */
import { expect, test } from '@playwright/test';
import { open, pickTool } from './helpers';
import { vp } from './scene-helpers';

test('an equipment rack: place it, put gear in it, and the units fill up', async ({ page }) => {
  await open(page, '/?testhooks');
  await pickTool(page, 'build-rack');
  const box = (await vp(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const racks = () =>
    page.evaluate(() =>
      Object.values((window as any).__homecad.store.getDoc().assemblies).filter(
        (a: any) => a.type === 'rack',
      ),
    );
  await expect.poll(async () => (await racks()).length).toBe(1);
  await expect(page.getByTestId('rack-editor')).toBeVisible();
  // a 42U rack, with nothing in it
  await expect(page.getByTestId('rack-map').locator('[data-unit]')).toHaveCount(42);
  await expect(page.getByTestId('rack-map').locator('[data-used="yes"]')).toHaveCount(0);
  // a 48 port switch (1U) then a 2U UPS
  await page.getByTestId('rack-gear').selectOption('network.unifi.usw-pro-48-poe');
  await page.getByTestId('rack-add').click();
  await expect(page.getByTestId('rack-map').locator('[data-used="yes"]')).toHaveCount(1);
  await page.getByTestId('rack-gear').selectOption('network.rack.ups-2u');
  await page.getByTestId('rack-add').click();
  await expect(page.getByTestId('rack-map').locator('[data-used="yes"]')).toHaveCount(3);
  const r: any = (await racks())[0];
  expect(r.params.items).toEqual([
    { item: 'network.unifi.usw-pro-48-poe', slot: 1 },
    { item: 'network.rack.ups-2u', slot: 2 },
  ]);
  // the switch is counted in the material list
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as any).__homecad
          .parts()
          .parts.some((p: any) => p.catalogItemId === 'network.unifi.usw-pro-48-poe'),
      ),
    )
    .toBe(true);
});
