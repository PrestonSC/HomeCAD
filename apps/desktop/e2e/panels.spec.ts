import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';
import { loadGrid, lookAt, pointOf, selection, ULID, vp } from './scene-helpers';

const tree = (page: Page) => page.getByTestId('project-tree');

test.describe('project tree', () => {
  test('lists the project, selecting a row selects the thing, selecting in the viewport reveals it', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 9, 3, (i) => (i < 4 ? 1 : null));
    // the assembly (a wall with 4 bricks) and 5 loose bricks sit under Site
    await expect(tree(page).getByRole('treeitem', { name: /Site/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    const wall = tree(page).getByTestId(`tree-assembly:${ULID(900001)}`);
    await expect(wall).toBeVisible();
    await wall.click();
    expect(await selection(page)).toEqual([{ kind: 'assembly', id: ULID(900001) }]);
    await expect(vp(page)).toHaveAttribute('data-outlines', '4');
    await expect(wall).toHaveAttribute('aria-selected', 'true');

    // select a loose brick in the viewport: the tree shows it selected
    await lookAt(page, 8, 3);
    const p = await pointOf(page, 8, 3);
    await page.mouse.click(p.x, p.y);
    await expect(tree(page).getByTestId(`tree-part:${ULID(8)}`)).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('keyboard: arrows move, Right expands, Enter selects', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 6, 3, (i) => (i < 3 ? 1 : null));
    const wall = tree(page).getByTestId(`tree-assembly:${ULID(900001)}`);
    await wall.focus();
    await page.keyboard.press('ArrowRight'); // expand the wall
    await expect(wall).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('ArrowDown'); // first brick of the wall
    await page.keyboard.press('Enter');
    const sel = await selection(page);
    expect(sel).toHaveLength(1);
    expect(sel[0]).toMatchObject({ kind: 'part' });
    await page.keyboard.press('ArrowLeft'); // up to the wall
    await expect(wall).toBeFocused();
  });
});

test.describe('properties', () => {
  test('editing a position moves the part, is undoable, and bad input is explained', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 4, 2);
    await lookAt(page, 1, 2);
    const p = await pointOf(page, 1, 2);
    await page.mouse.click(p.x, p.y);
    const x = page.getByTestId('prop-pos-x');
    await expect(x).toBeVisible();

    await x.fill('banana');
    await x.press('Enter');
    await expect(page.getByRole('alert')).toBeVisible();

    await x.fill('3m');
    await x.press('Enter');
    await expect(page.getByRole('alert')).toHaveCount(0);
    const posX = (): Promise<number> =>
      page.evaluate(
        (id) =>
          (
            window as unknown as {
              __homecad: {
                store: {
                  getDoc(): { parts: Record<string, { transform: { position: { x: number } } }> };
                };
              };
            }
          ).__homecad.store.getDoc().parts[id]!.transform.position.x,
        ULID(1),
      );
    expect(await posX()).toBe(3000);

    await page.keyboard.press('Control+z');
    expect(await posX()).toBe(0);
  });

  test('name, hidden and the layer are edited through commands', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 3, 3);
    await lookAt(page, 2, 3);
    const p = await pointOf(page, 2, 3);
    await page.mouse.click(p.x, p.y);
    await page.getByTestId('prop-name').fill('Corner brick');
    await page.getByTestId('prop-name').press('Enter');
    await expect(page.getByTestId('properties-part').getByRole('heading')).toHaveText(
      'Corner brick',
    );
    await expect(page.getByTestId(`tree-part:${ULID(2)}`)).toContainText('Corner brick');

    await expect(vp(page)).toHaveAttribute('data-parts', '3');
    await page.getByTestId('prop-hidden').check();
    await expect(vp(page)).toHaveAttribute('data-parts', '2'); // hidden parts are not drawn
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await expect(page.getByTestId('menu-item-edit.undo')).toContainText('Edit part');
  });

  test('nothing selected, or several things, says so', async ({ page }) => {
    await open(page, '/?testhooks');
    await expect(page.getByTestId('panel-properties')).toContainText('Nothing selected');
    await loadGrid(page, 4, 2);
    await lookAt(page, 1, 2);
    const a = await pointOf(page, 1, 2);
    const b = await pointOf(page, 2, 2);
    await page.mouse.click(a.x, a.y);
    await page.keyboard.down('Shift');
    await page.mouse.click(b.x, b.y);
    await page.keyboard.up('Shift');
    await expect(page.getByTestId('panel-properties')).toContainText('2 items selected');
  });
});

test.describe('layers', () => {
  test('add a layer, put a part on it, hide it, and undo', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 3, 3);
    await page.getByRole('tab', { name: 'Layers' }).click();
    await page.getByLabel('New layer name').fill('Framing');
    await page.getByRole('button', { name: 'Add' }).click();
    await expect(page.getByTestId('layer-Framing')).toBeVisible();

    await lookAt(page, 2, 3);
    const p = await pointOf(page, 2, 3);
    await page.mouse.click(p.x, p.y);
    await page.getByTestId('prop-layer').selectOption({ label: 'Framing' });
    await expect(page.getByTestId('layer-Framing')).toContainText('1');

    await expect(vp(page)).toHaveAttribute('data-parts', '3');
    await page.getByLabel('Show Framing').uncheck();
    await expect(vp(page)).toHaveAttribute('data-parts', '2');
    await page.getByLabel('Show Framing').check();
    await expect(vp(page)).toHaveAttribute('data-parts', '3');

    await page.getByLabel('Show Framing').uncheck();
    await expect(vp(page)).toHaveAttribute('data-parts', '2');
    await page.keyboard.press('Control+z');
    await expect(vp(page)).toHaveAttribute('data-parts', '3');
    await expect(page.getByLabel('Show Framing')).toBeChecked();
  });
});
