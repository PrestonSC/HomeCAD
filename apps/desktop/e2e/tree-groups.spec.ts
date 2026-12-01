/* eslint-disable @typescript-eslint/no-explicit-any -- these tests reach into the app through the test hook */
import { expect, test, type Page } from '@playwright/test';
import { open, pickTool } from './helpers';

const type = async (page: Page, text: string) => {
  await page.getByTestId('command-line').fill(text);
  await page.keyboard.press('Enter');
};

test('group two assemblies from the project tree, then ungroup', async ({ page }) => {
  await open(page, '/?testhooks');
  await page.evaluate(() => {
    const t = (
      window as unknown as {
        __homecadTools: { setSnaps(s: Set<string>): void; setGrid(n: null): void };
      }
    ).__homecadTools;
    t.setSnaps(new Set());
    t.setGrid(null);
  });
  await pickTool(page, 'build-slab');
  await type(page, '0,0');
  await type(page, "10',10'");
  await pickTool(page, 'build-footing');
  await type(page, "20',20'");
  const rows = page.getByTestId('project-tree').getByRole('treeitem');
  await expect(rows.filter({ hasText: 'Slab' })).toHaveCount(1);
  await expect(page.getByTestId('tree-group')).toBeDisabled();
  await rows.filter({ hasText: 'Slab' }).click();
  await rows.filter({ hasText: 'Footing' }).click({ modifiers: ['Shift'] });
  await expect(page.getByTestId('tree-group')).toBeEnabled();
  await page.getByTestId('tree-group').click();
  await expect(rows.filter({ hasText: 'Group 1' })).toHaveCount(1);
  await expect(page.getByTestId('tree-ungroup')).toBeEnabled();
  await page.getByTestId('tree-ungroup').click();
  await expect(rows.filter({ hasText: 'Group 1' })).toHaveCount(0);
  await expect(rows.filter({ hasText: 'Slab' })).toHaveCount(1);
});

test('a new group opens its name for typing, becomes where new things go, and says so', async ({
  page,
}) => {
  await open(page, '/?testhooks');
  await page.getByTestId('tree-new-group').click();
  const name = page.getByTestId('tree-rename');
  await expect(name).toBeFocused();
  await page.keyboard.type('Front Deck');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('group-active')).toContainText('New things go into Front Deck');
  await expect(page.getByTestId('group-active')).toHaveAttribute('data-on', 'true');
  // the coloured bar is not white
  const bg = await page
    .getByTestId('group-active')
    .evaluate((el) => getComputedStyle(el).borderLeftColor);
  expect(bg).not.toBe('rgb(255, 255, 255)');
  await page.getByTestId('active-group').selectOption('');
  await expect(page.getByTestId('group-active')).toContainText('not going into a group');
});

test('clicking a group’s name keeps it as where new things go; dragging a row onto a group moves it there', async ({
  page,
}) => {
  await open(page, '/?testhooks');
  await page.evaluate(() => {
    const app = (window as any).__homecad;
    const phase = app.store.getDoc().phases.find((p: any) => p.kind === 'new').id;
    for (let i = 1; i <= 3; i++)
      app.bus.dispatch({
        type: 'part.create',
        payload: {
          part: {
            id: String(i).padStart(26, '0'),
            phaseCreatedId: phase,
            catalogItemId: 'lumber.spf.2x4',
            transform: {
              position: { x: i * 100, y: 0, z: 0 },
              rotation: { x: 0, y: 0, z: 0, w: 1 },
            },
            dims: { kind: 'linear', length: 1000 },
            ops: [],
          },
        },
      });
    app.newGroup('Front Deck');
    app.newGroup('Back Deck');
  });
  const state = () =>
    page.evaluate(() => {
      const d = (window as any).__homecad.store.getDoc();
      return {
        active: (window as any).__homecad.getSnapshot().activeGroupId,
        groups: Object.values(d.groups).map((g: any) => ({
          name: g.name,
          members: g.memberIds.length,
        })),
      };
    });
  // a click on the name of a group does not switch "new things go here" off
  const row = (name: string) =>
    page.locator('.tree-row[data-kind="group"]', { hasText: name }).first();
  await page.getByTestId('tree-groups').click(); // open the Groups section
  await expect(row('Back Deck')).toBeVisible();
  const before = (await state()).active;
  await row('Back Deck').locator('.tree-label').click();
  expect((await state()).active).toBe(before);
  // drag part 1 onto Front Deck with the pointer
  const part = page.getByTestId('tree-part:' + '1'.padStart(26, '0'));
  const from = (await part.boundingBox())!;
  const to = (await row('Front Deck').boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + from.height / 2 + 12, { steps: 3 });
  await expect(page.getByTestId('drag-ghost')).toBeVisible();
  await page.mouse.move(to.x + 60, to.y + to.height / 2, { steps: 6 });
  await expect(row('Front Deck')).toHaveAttribute('data-drop', 'true');
  await page.mouse.up();
  await expect
    .poll(async () => (await state()).groups.find((g) => g.name === 'Front Deck')!.members)
    .toBe(1);
  // and on to the other group, from inside the first
  await row('Front Deck').locator('.tree-twisty').click(); // open it to see what is inside
  const inside = page
    .locator('[data-testid^="tree-group:"][data-testid$="part:' + '1'.padStart(26, '0') + '"]')
    .first();
  await expect(inside).toBeVisible();
  const a = (await inside.boundingBox())!;
  const b = (await row('Back Deck').boundingBox())!;
  await page.mouse.move(a.x + 60, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 80, a.y + a.height / 2 + 14, { steps: 3 });
  await page.mouse.move(b.x + 60, b.y + b.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => (await state()).groups.map((g) => `${g.name}:${g.members}`).sort())
    .toEqual(['Back Deck:1', 'Front Deck:0']);
});
