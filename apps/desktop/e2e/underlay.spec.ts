import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { open } from './helpers';
import { vp } from './scene-helpers';

const SAMPLE = fileURLToPath(new URL('../../../examples/sample-plat.dxf', import.meta.url));

test('import a plat DXF as an underlay, see it in the view, and remove it', async ({ page }) => {
  await open(page, '/?testhooks');
  await page.getByRole('tab', { name: 'Site', exact: true }).click();
  await page.getByTestId('underlay-file').setInputFiles(SAMPLE);
  await expect(page.getByTestId('underlay-row')).toHaveCount(1);
  // the boundary (4) + the easement (1) + the road arc (many) + the corner arc + the tree circle: well over 10 segments
  await expect
    .poll(async () => Number(await vp(page).getAttribute('data-site-underlay')))
    .toBeGreaterThan(10);
  await expect(page.getByTestId('message')).toContainText(/Imported 5 lines/);

  await page.getByRole('button', { name: 'Remove underlay 1' }).click();
  await expect(page.getByTestId('underlay-row')).toHaveCount(0);
  await expect(vp(page)).toHaveAttribute('data-site-underlay', '0');
  // undo brings it back
  await page.evaluate(() =>
    (window as unknown as { __homecad: { bus: { undo(): void } } }).__homecad.bus.undo(),
  );
  await expect(page.getByTestId('underlay-row')).toHaveCount(1);
});

test('a file that is not a DXF is refused with a reason', async ({ page }) => {
  await open(page, '/?testhooks');
  await page.getByRole('tab', { name: 'Site', exact: true }).click();
  await page.getByTestId('underlay-file').setInputFiles({
    name: 'notes.dxf',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello world'),
  });
  await expect(page.getByTestId('message')).toContainText(/does not look like an ASCII DXF/);
  await expect(page.getByTestId('underlay-row')).toHaveCount(0);
});
