import { expect, test } from '@playwright/test';
import { chooseMenu, open, waitForAppFile } from './helpers';

const API = 'https://api.github.com/repos/PrestonSC/HomeCAD/releases/latest';

test('Help → Check for Updates says when a newer release exists, and when there is none', async ({
  page,
}) => {
  await page.route(API, (route) =>
    route.fulfill({
      json: {
        tag_name: 'v9.0.0',
        html_url: 'https://github.com/PrestonSC/HomeCAD/releases/tag/v9.0.0',
        body: 'New things\n- one\n- two',
      },
    }),
  );
  await open(page);
  await chooseMenu(page, 'Help', 'Check for Updates…');
  await expect(page.getByTestId('update-available')).toContainText('Version 9.0.0 is available');
  await expect(page.getByTestId('update-available')).toContainText('one');
  await expect(page.getByTestId('update-download')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.unroute(API);
  await page.route(API, (route) => route.fulfill({ status: 404, json: {} }));
  await chooseMenu(page, 'Help', 'Check for Updates…');
  await expect(page.getByTestId('update-current')).toBeVisible();
});

test('a failed check says so, and the start-up option is remembered', async ({ page }) => {
  await page.route(API, (route) => route.abort());
  await open(page);
  await chooseMenu(page, 'Help', 'Check for Updates…');
  await expect(page.getByTestId('update-error')).toBeVisible();
  await page.getByTestId('update-on-start').check();
  await waitForAppFile(page, 'update-check.json');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByTestId('shell').waitFor();
  await chooseMenu(page, 'Help', 'Check for Updates…');
  await expect(page.getByTestId('update-on-start')).toBeChecked();
});
