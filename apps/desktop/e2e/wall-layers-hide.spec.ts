/* eslint-disable @typescript-eslint/no-explicit-any -- reaches into the app through the test hook */
import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('a wall layer can be hidden without removing it, and the sheathing taped', async ({
  page,
}) => {
  await open(page, '/?testhooks');
  await page.evaluate(async () => {
    const r = await fetch('/examples/house-with-roof.hcad');
    const b = new Uint8Array(await r.arrayBuffer());
    await (window as any).__homecad.openExample('house-with-roof.hcad', b);
  });
  const id = await page
    .evaluate(
      () =>
        Object.values((window as any).__homecad.store.getDoc().assemblies).find(
          (x: any) => x.type === 'wall',
        ) as any,
    )
    .then((a: any) => a.id as string);
  await page.evaluate(
    (i) => (window as any).__homecad.selection.select([{ kind: 'assembly', id: i }], 'replace'),
    id,
  );
  const layersBefore = await page.evaluate(
    (i) => (window as any).__homecad.store.getDoc().assemblies[i].params.layers.length,
    id,
  );
  await page.getByTestId('wall-layer-hide-0').scrollIntoViewIfNeeded();
  await page.getByTestId('wall-layer-hide-0').click();
  await expect(page.getByTestId('wall-layer-hide-0')).toHaveText('Show');
  // still in the wall
  expect(
    await page.evaluate(
      (i) => (window as any).__homecad.store.getDoc().assemblies[i].params.layers.length,
      id,
    ),
  ).toBe(layersBefore);
  await page.getByTestId('wall-layer-hide-0').click();
  await expect(page.getByTestId('wall-layer-hide-0')).toHaveText('Hide');
  await page.getByTestId('wall-sheathing-tape').check();
  expect(
    await page.evaluate(
      (i) => (window as any).__homecad.store.getDoc().assemblies[i].params.sheathingTape,
      id,
    ),
  ).toBe('sheathing.zip-tape.3_75x90');
});
