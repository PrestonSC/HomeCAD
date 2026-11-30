import { expect, test } from '@playwright/test';
import { chooseMenu, open } from './helpers';

test('Help opens, searches, lists shortcuts and opens an example project', async ({ page }) => {
  await open(page, '/?testhooks');
  await page.keyboard.press('F1');
  await expect(page.getByTestId('help-dialog')).toBeVisible();
  await expect(page.getByTestId('help-body')).toContainText('Welcome to HomeCAD');

  await page.getByTestId('help-search').fill('retaining');
  await page.getByRole('button', { name: 'Retaining wall' }).first().click();
  await expect(page.getByTestId('help-body')).toContainText('holds back a slope');

  await page.getByTestId('help-search').fill('');
  await page.getByTestId('help-topic-shortcuts').click();
  await expect(page.getByTestId('help-body')).toContainText('Ctrl+K');

  await page.getByTestId('help-topic-examples').click();
  await expect(page.getByTestId('help-open-deck-stairs-railing')).toBeVisible();
  await page.getByTestId('help-open-deck-stairs-railing').click();
  await expect(page.getByTestId('message')).toContainText('Opened the example');
  await expect(page.getByTestId('project-name')).toContainText('Deck, stairs and railing');
  // the new project is framed: the deck is 16 ft across, so the camera is a few metres away, not the 67 m of the empty home view
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __homecadView: { current: { view: { distance: number } } } })
            .__homecadView.current.view.distance,
      ),
    )
    .toBeLessThan(25_000);
});

test('a Try it button starts the tool', async ({ page }) => {
  await open(page);
  await chooseMenu(page, 'Help', 'Help and Guides');
  await page.getByTestId('help-topic-build-groundPaint').click();
  await page.getByTestId('help-try').click();
  await expect(page.getByTestId('help-dialog')).toBeHidden();
  await expect(page.getByTestId('tool-prompt')).toContainText('Ground paint', { ignoreCase: true });
});
