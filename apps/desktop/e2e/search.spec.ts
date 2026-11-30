import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('Ctrl+K searches commands, tools and the catalog', async ({ page }) => {
  await open(page, '/');
  await page.keyboard.press('Control+k');
  const input = page.getByTestId('search-input');
  await expect(input).toBeFocused();

  await input.fill('draw deck');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('search-dialog')).toBeHidden();
  await expect(page.getByTestId('tool-prompt')).toContainText('deck', { ignoreCase: true });

  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await page.getByTestId('search-input').fill('2x4');
  await expect(page.getByTestId('search-result').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('search-dialog')).toBeHidden();
});
