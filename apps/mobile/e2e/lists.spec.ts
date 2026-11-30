import { expect, test, type Page } from '@playwright/test';
import { createCloud, signInWithPassword } from '@homecad/sync';
import { ANON_KEY, codeFor, SUPABASE_URL, seedList, uniqueEmail } from './helpers';

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/');
  await page.getByTestId('email').fill(email);
  await page.getByTestId('send-code').click();
  await page.getByTestId('code').fill(await codeFor(email));
  await page.getByTestId('verify').click();
  await expect(page.getByTestId('lists')).toBeVisible();
}

test('sign in with an emailed code, then check items off and add one', async ({ page }) => {
  const email = uniqueEmail('shopper');
  await seedList(email);
  await signIn(page, email);

  await page.getByTestId('list-card').click();
  await expect(page.getByTestId('progress')).toHaveText('0 of 3 bought');
  await expect(page.getByTestId('item')).toHaveCount(3);

  // Tick one, buy part of another.
  const first = page.getByTestId('item').filter({ hasText: '2x8x12' });
  await first.getByTestId('tick').check();
  await expect(first).toHaveAttribute('data-status', 'done');
  const second = page.getByTestId('item').filter({ hasText: '2x6x8' });
  await second.getByTestId('plus').click();
  await expect(second).toHaveAttribute('data-status', 'partial');
  await expect(page.getByTestId('progress')).toHaveText('1 of 3 bought');

  // It survives a reload: the server has it.
  await page.reload();
  await expect(page.getByTestId('item').filter({ hasText: '2x8x12' })).toHaveAttribute(
    'data-status',
    'done',
  );

  // Hide bought, search.
  await page.getByTestId('hide-purchased').check();
  await expect(page.getByTestId('item')).toHaveCount(2);
  await page.getByTestId('search').fill('hanger');
  await expect(page.getByTestId('item')).toHaveCount(1);
  await page.getByTestId('search').fill('');

  // Add something that was not on the list.
  await page.getByTestId('new-name').fill('Deck screws');
  await page.getByTestId('new-qty').fill('2');
  await page.getByTestId('add-item').click();
  await expect(page.getByTestId('item').filter({ hasText: 'Deck screws' })).toHaveCount(1);
});

test('a wrong code is refused with a plain message', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('email').fill(uniqueEmail('wrong'));
  await page.getByTestId('send-code').click();
  await page.getByTestId('code').fill('000000');
  await page.getByTestId('verify').click();
  await expect(page.getByTestId('sign-in-error')).toBeVisible();
});

test('another account sees none of those lists', async ({ page }) => {
  await seedList(uniqueEmail('owner'), 'Private list');
  const email = uniqueEmail('stranger');
  await signIn(page, email);
  await expect(page.getByTestId('no-lists')).toBeVisible();
  await expect(page.getByTestId('list-card')).toHaveCount(0);
});

test('a password set on the phone lets the computer sign in', async ({ page }) => {
  const email = uniqueEmail('desk');
  await signIn(page, email);
  await page.getByTestId('desktop-password').fill('short');
  await page.getByTestId('save-password').click();
  await expect(page.getByTestId('password-message')).toContainText('at least 8');
  await page.getByTestId('desktop-password').fill('correct horse battery');
  await page.getByTestId('save-password').click();
  await expect(page.getByTestId('password-message')).toContainText('Saved');

  const cloud = createCloud({ url: SUPABASE_URL, anonKey: ANON_KEY, persistSession: false });
  expect((await signInWithPassword(cloud, email, 'wrong password!')).ok).toBe(false);
  const ok = await signInWithPassword(cloud, email, 'correct horse battery');
  expect(ok.ok).toBe(true);
});
