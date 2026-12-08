import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('the Sketch tab draws sketches that show in the other views, and each can be hidden', async ({
  page,
}) => {
  await open(page, '/?testhooks');
  await page.getByRole('tab', { name: 'Sketch', exact: true }).click();
  await expect(page.getByTestId('sketch-panel')).toBeVisible();
  // opening the tab starts the sketch tool
  await expect(page.getByTestId('tool-prompt')).toContainText(/sketch/i);
  const type = async (text: string) => {
    await page.getByTestId('command-line').fill(text);
    await page.keyboard.press('Enter');
  };
  await type('0,0');
  await type('@120,0');
  await type('@0,80');
  await page.keyboard.press('Enter'); // an empty entry ends the line
  await expect(page.getByTestId('sketch-list').locator('.sketch-chip')).toHaveCount(1);
  const lines = (id: string) => page.getByTestId(id).getAttribute('data-sketch-lines');
  // it shows in the 3D view
  await page.getByRole('tab', { name: '3D', exact: true }).click();
  await expect.poll(() => lines('viewport-3d')).toBe('2');
  // and can be hidden from the Sketch tab
  await page.getByRole('tab', { name: 'Sketch', exact: true }).click();
  await page
    .getByTestId('sketch-list')
    .getByRole('button', { name: /^Hide / })
    .click();
  await page.getByRole('tab', { name: '3D', exact: true }).click();
  await expect.poll(() => lines('viewport-3d')).toBe('0');
  // shown again from Properties
  await page.getByRole('tab', { name: 'Sketch', exact: true }).click();
  await page
    .getByTestId('sketch-list')
    .getByRole('button', { name: /^Show / })
    .click();
  await page.getByRole('tab', { name: 'Plan', exact: true }).click();
  await expect.poll(() => lines('viewport-plan')).toBe('2');
});
