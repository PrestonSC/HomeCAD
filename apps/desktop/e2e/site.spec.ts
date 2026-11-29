import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const vp = (page: Page) => page.getByTestId('viewport-3d');

async function drawLot(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Site' }).click();
  const calls = [`N0-00-00E 150'`, `N90-00-00E 100'`, `S0-00-00E 150'`, `S90-00-00W 100'`];
  for (const [i, c] of calls.entries()) await page.getByTestId(`site-call-${i}`).fill(c);
  await page.getByTestId('site-draw-boundary').click();
}

test.describe('site', () => {
  test('four survey calls draw a closed lot, with its area and closure', async ({ page }) => {
    await open(page, '/?testhooks');
    await drawLot(page);
    await expect(vp(page)).toHaveAttribute('data-site-boundary', '4');
    await expect(page.getByTestId('site-area')).toContainText('15000 sq ft');
    await expect(page.getByTestId('site-closure')).toContainText('exact');
    // undo takes it back
    await page.keyboard.press('Control+z');
    await expect(vp(page)).toHaveAttribute('data-site-boundary', '0');
  });

  test('a bad call says which line and draws nothing', async ({ page }) => {
    await open(page, '/?testhooks');
    await page.getByRole('tab', { name: 'Site' }).click();
    await page.getByTestId('site-call-0').fill('hello');
    await page.getByTestId('site-call-1').fill(`N90E 100'`);
    await page.getByTestId('site-call-2').fill(`S0E 100'`);
    await page.getByTestId('site-draw-boundary').click();
    await expect(page.getByRole('alert').first()).toContainText('Line 1');
    await expect(vp(page)).toHaveAttribute('data-site-boundary', '0');
  });

  test('setbacks cut into the buildable area, and a deck inside one is a problem', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await drawLot(page);
    await page.getByTestId('site-setback-0').fill("25'");
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('site-buildable')).toContainText('11250 sq ft');
    // the first edge runs up the west side: a deck against it is inside the 25' setback
    await page.evaluate(() => {
      const app = (
        window as unknown as {
          __homecad: {
            store: { getDoc(): { phases: Array<{ id: string; kind: string }> } };
            bus: { dispatch(c: unknown): { ok: boolean } };
          };
        }
      ).__homecad;
      const phase = app.store.getDoc().phases.find((p) => p.kind === 'new')!.id;
      app.bus.dispatch({
        type: 'assembly.create',
        payload: {
          assembly: {
            id: '01JE5HC0DEDECK00000000000B',
            type: 'deck',
            typeVersion: 1,
            phaseCreatedId: phase,
            host: { kind: 'site' },
            placement: {
              position: { x: 1000, y: 10000, z: 0 },
              rotation: { x: 0, y: 0, z: 0, w: 1 },
            },
            params: {
              outline: {
                outer: [
                  { x: 0, y: 0 },
                  { x: 4000, y: 0 },
                  { x: 4000, y: 3000 },
                  { x: 0, y: 3000 },
                ],
              },
            },
            relations: [],
            overrides: {},
          },
        },
      });
    });
    await page.getByRole('tab', { name: 'Problems' }).click();
    await expect(page.getByTestId('panel-problems')).toContainText(
      /reaches outside the buildable area/,
      { timeout: 15_000 },
    );
  });

  test('survey points become a surface with contours; spot elevations add to it', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await page.getByRole('tab', { name: 'Site' }).click();
    const rows: string[] = [];
    for (let x = 0; x <= 5; x++)
      for (let y = 0; y <= 5; y++) rows.push(`${x * 10},${y * 10},${100 + x * 2 + y}`);
    await page.getByTestId('site-points').fill(rows.join('\n'));
    await page.getByTestId('site-import-points').click();
    await expect(page.getByTestId('site-terrain-message')).toContainText('Imported 36 points');
    await expect(page.getByTestId('site-terrain-kind')).toContainText('Surveyed: 36 points');
    await expect(vp(page)).toHaveAttribute('data-site-terrain', 'on');
    await expect
      .poll(async () => Number(await vp(page).getAttribute('data-site-contours')))
      .toBeGreaterThan(5);
    await page.getByTestId('site-contours').selectOption('');
    await expect(vp(page)).toHaveAttribute('data-site-contours', '0');
    // too few points
    await page.getByTestId('site-points').fill('0,0,0\n1,1,1');
    await page.getByTestId('site-import-points').click();
    await expect(page.getByTestId('site-terrain-message')).toContainText('at least 3');
    // spot elevations through the tool
    await page.getByTestId('tool-spot').click();
    await page.getByTestId('command-line').fill('500,500,50');
    await page.keyboard.press('Enter');
    await page.evaluate(() =>
      (window as unknown as { __homecadTools: { confirm(): void } }).__homecadTools.confirm(),
    );
    await expect(page.getByTestId('site-terrain-kind')).toContainText('37 points');
  });

  test('the sun needs a location, then lights the scene and reports where it is', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await page.getByRole('tab', { name: 'Site' }).click();
    await expect(page.getByTestId('site-sun')).toBeDisabled();
    await page.getByTestId('site-lat').fill('51.4779');
    await page.keyboard.press('Enter');
    await page.getByTestId('site-lon').fill('-0.0015');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('site-sun')).toBeEnabled();
    await page.getByTestId('site-sun').check();
    await expect(vp(page)).toHaveAttribute('data-sun', 'on');
    await expect(page.getByTestId('site-sun-position')).toContainText('° up');
    await page.getByTestId('site-sun').uncheck();
    await expect(vp(page)).toHaveAttribute('data-sun', 'off');
  });
});
