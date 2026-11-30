import { expect, test, type Page } from '@playwright/test';
import { codeFor, seedList, uniqueEmail } from './helpers';

async function openList(page: Page, email: string): Promise<void> {
  await page.goto('/');
  await page.getByTestId('email').fill(email);
  await page.getByTestId('send-code').click();
  await page.getByTestId('code').fill(await codeFor(email));
  await page.getByTestId('verify').click();
  await page.getByTestId('list-card').click();
  await expect(page.getByTestId('item')).toHaveCount(3);
}

test('check three items offline; they reach the server when the phone is back online', async ({
  page,
  context,
}) => {
  const email = uniqueEmail('offline');
  await seedList(email);
  await openList(page, email);

  await context.setOffline(true);
  await expect(page.getByTestId('banner')).toContainText('Offline');
  const ticks = page.getByTestId('tick');
  for (let i = 0; i < 3; i++) await ticks.nth(i).check();
  await expect(page.getByTestId('progress')).toHaveText('3 of 3 bought');
  await expect(page.getByTestId('banner')).toContainText('3 changes saved on this phone');

  // an item added while offline also waits
  await page.getByTestId('new-name').fill('Tape');
  await page.getByTestId('add-item').click();
  await expect(page.getByTestId('item').filter({ hasText: 'Tape' })).toHaveCount(1);

  await context.setOffline(false);
  await expect(page.getByTestId('banner')).toHaveCount(0, { timeout: 15_000 });

  // the server has all of it: a fresh load shows the same
  await page.reload();
  await expect(page.getByTestId('item')).toHaveCount(4);
  await expect(page.getByTestId('progress')).toHaveText('3 of 4 bought');
});

test('the app and the last list open with no connection at all', async ({ page, context }) => {
  const email = uniqueEmail('cached');
  await seedList(email);
  await openList(page, email);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  // give the service worker time to finish caching the app
  await page.waitForTimeout(1500);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('item')).toHaveCount(3);
  await expect(page.getByTestId('banner')).toContainText('Offline');
});
