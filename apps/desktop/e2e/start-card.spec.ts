import { expect, test } from '@playwright/test';
import { open } from './helpers';

test.describe('the start card in an empty project', () => {
  test('offers first steps, starts a tool, and stays away once dismissed', async ({ page }) => {
    await open(page, '/?testhooks&startcard');
    const card = page.getByTestId('start-card');
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: /Draw walls/ }).click();
    await expect(card).toHaveCount(0);
    await expect(page.getByTestId('tool-prompt')).toContainText(/wall/i);
    // "Do not show this again" is remembered
    await page.evaluate(() => localStorage.removeItem('homecad.startCard.dismissed'));
    await page.reload();
    await page
      .getByTestId('start-card')
      .getByRole('button', { name: /Do not show/ })
      .click();
    await page.reload();
    await expect(page.getByTestId('start-card')).toHaveCount(0);
  });
});
