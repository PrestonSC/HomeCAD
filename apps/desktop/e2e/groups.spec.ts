import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';
import { chooseItem, docParts, lookDown, screenAt, selectionHook, vp } from './scene-helpers';

async function click(page: Page, x: number, y: number, z = 0): Promise<void> {
  const p = await screenAt(page, x, y, z);
  await page.mouse.click(p.x, p.y);
}
async function noSnaps(page: Page): Promise<void> {
  await page.evaluate(() => {
    const t = (
      window as unknown as {
        __homecadTools: { setSnaps(s: Set<string>): void; setGrid(n: null): void };
      }
    ).__homecadTools;
    t.setSnaps(new Set());
    t.setGrid(null);
  });
}
/** Two 2x4s side by side, both selected. */
async function twoBoards(page: Page): Promise<string[]> {
  await chooseItem(page, '2x4');
  await page.keyboard.press('p');
  await lookDown(page, 600, 300, 5000);
  await noSnaps(page);
  // each board is sized by hand: Shift+click for its start
  for (const y of [0, 300]) {
    const a = await screenAt(page, 0, y, 0);
    await page.keyboard.down('Shift');
    await page.mouse.click(a.x, a.y);
    await page.keyboard.up('Shift');
    await click(page, 1000, y);
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const ids = (await docParts(page)).parts.map((p) => p.id);
  await selectionHook(page, ids);
  return ids;
}

test.describe('groups', () => {
  test('Ctrl+G groups the selection, clicking selects the group, Ctrl+Shift+G breaks it up', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    const ids = await twoBoards(page);
    await page.keyboard.press('Control+g');
    let d = await docParts(page);
    expect(d.groups).toHaveLength(1);
    expect(d.parts.every((p) => p.groupId === d.groups[0]!.id)).toBe(true);

    await page.keyboard.press('Escape');
    await click(page, 500, 0, 40); // click one board
    const sel = await page.evaluate(
      () =>
        (window as unknown as { __homecad: { selection: { selection: { items: unknown[] } } } })
          .__homecad.selection.selection.items,
    );
    expect(sel).toEqual([{ kind: 'group', id: d.groups[0]!.id }]);
    await expect(vp(page)).toHaveAttribute('data-outlines', String(ids.length));

    await page.keyboard.press('Control+Shift+g');
    d = await docParts(page);
    expect(d.groups).toHaveLength(0);
    expect(d.parts.every((p) => p.groupId === undefined)).toBe(true);
    await page.keyboard.press('Control+z');
    expect((await docParts(page)).groups).toHaveLength(1);
  });

  test('grouping one part is refused with a message', async ({ page }) => {
    await open(page, '/?testhooks');
    const ids = await twoBoards(page);
    await selectionHook(page, [ids[0]!]);
    await page.keyboard.press('Control+g');
    await expect(page.getByRole('alert')).toContainText('two or more');
    expect((await docParts(page)).groups).toHaveLength(0);
  });
});

test.describe('components', () => {
  test('AC: insert a component twice, edit the master, and every copy follows', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await twoBoards(page);
    await page.getByRole('tab', { name: 'Project' }).click();
    await page.getByLabel('Component name').fill('Pair');
    await page.getByTestId('make-component').click();
    await expect(page.getByTestId('component-Pair')).toContainText('×1');

    // insert it twice
    await page.getByTestId('component-Pair').getByRole('button', { name: 'Insert' }).click();
    await expect(page.getByTestId('tool-prompt')).toContainText('click where it goes');
    await click(page, 1900, 0);
    await click(page, 2700, 0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('component-Pair')).toContainText('×3');
    let d = await docParts(page);
    const shown = d.parts.filter((p) => !p.hidden);
    expect(shown).toHaveLength(6); // three instances of two boards; the masters are hidden
    await expect(vp(page)).toHaveAttribute('data-parts', '6');

    // edit: the masters appear, lengthen one, press Done
    await page.getByTestId('component-Pair').getByRole('button', { name: 'Edit' }).click();
    await expect(vp(page)).toHaveAttribute('data-parts', '8');
    const master = d.groups.find((g) => g.meta?.component === 'definition')!.memberIds[0]!;
    await page.evaluate(
      (id) =>
        (
          window as unknown as { __homecad: { bus: { dispatch(c: unknown): unknown } } }
        ).__homecad.bus.dispatch({
          type: 'part.update',
          payload: { id, patch: { dims: { kind: 'linear', length: 1500 } } },
        }),
      master,
    );
    await page.getByTestId('component-Pair').getByRole('button', { name: 'Done' }).click();
    await expect(vp(page)).toHaveAttribute('data-parts', '6');
    d = await docParts(page);
    const lengths = d.parts
      .filter((p) => !p.hidden)
      .map((p) => p.dims.length)
      .sort();
    expect(lengths.filter((l) => l === 1500)).toHaveLength(3); // one lengthened board in each of the three instances
    expect(lengths.filter((l) => (l ?? 0) < 1100)).toHaveLength(3); // the other board of each instance is unchanged (about 1000 mm: a click is accurate to a pixel)

    // the whole update is one undo step
    await page.keyboard.press('Control+z');
    d = await docParts(page);
    expect(d.parts.filter((p) => !p.hidden && p.dims.length === 1500)).toHaveLength(0);
  });

  test('a component cannot be deleted while it is used', async ({ page }) => {
    await open(page, '/?testhooks');
    await twoBoards(page);
    await page.getByRole('tab', { name: 'Project' }).click();
    await page.getByLabel('Component name').fill('Pair');
    await page.getByTestId('make-component').click();
    await expect(page.getByRole('button', { name: 'Delete component Pair' })).toBeDisabled();
  });
});
