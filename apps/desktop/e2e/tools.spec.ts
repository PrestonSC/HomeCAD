import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';
import { chooseItem, lookDown, parts, screenAt } from './scene-helpers';

const prompt = (page: Page) => page.getByTestId('tool-prompt');
const commandLine = (page: Page) => page.getByTestId('command-line');

async function click(page: Page, x: number, y: number, z = 0): Promise<void> {
  const p = await screenAt(page, x, y, z);
  await page.mouse.click(p.x, p.y);
}
async function move(page: Page, x: number, y: number, z = 0): Promise<void> {
  const p = await screenAt(page, x, y, z);
  await page.mouse.move(p.x, p.y);
}

test.describe('place part', () => {
  test('a brick with one click, undoable', async ({ page }) => {
    await open(page, '/?testhooks');
    await chooseItem(page, 'modular brick');
    await page.keyboard.press('p');
    await expect(prompt(page)).toContainText('click where it goes');
    await lookDown(page);
    await click(page, 500, 300);
    const placed = await parts(page);
    expect(placed).toHaveLength(1);
    expect(placed[0]!.catalogItemId).toContain('brick');
    expect(placed[0]!.transform.position.x).toBeCloseTo(500, -1);
    expect(placed[0]!.transform.position.y).toBeCloseTo(300, -1);
    await page.keyboard.press('Control+z');
    expect(await parts(page)).toHaveLength(0);
  });

  test('AC: a 2x4 from two clicks, and one with a typed length: 3\' 6" is exact', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await chooseItem(page, '2x4');
    await page.keyboard.press('p');
    await lookDown(page);
    await click(page, 0, 0);
    await click(page, 1200, 0);
    let all = await parts(page);
    expect(all).toHaveLength(1);
    expect(all[0]!.dims.length).toBeCloseTo(1200, -1);

    await click(page, 0, 500);
    await move(page, 3000, 500);
    await page.keyboard.type(`3' 6"`); // typing in the viewport goes to the command line
    await expect(commandLine(page)).toBeFocused();
    await expect(commandLine(page)).toHaveValue(`3' 6"`);
    await page.keyboard.press('Enter');
    all = await parts(page);
    expect(all).toHaveLength(2);
    expect(all[1]!.dims.length).toBeCloseTo(1066.8, 6);
  });

  test('a bad entry is explained and nothing is placed', async ({ page }) => {
    await open(page, '/?testhooks');
    await chooseItem(page, '2x4');
    await page.keyboard.press('p');
    await lookDown(page);
    await click(page, 0, 0);
    await commandLine(page).fill('banana');
    await commandLine(page).press('Enter');
    await expect(page.getByTestId('tool-error')).toBeVisible();
    expect(await parts(page)).toHaveLength(0);
  });

  test('a 4 × 8 sheet from a typed size', async ({ page }) => {
    await open(page, '/?testhooks');
    await chooseItem(page, 'osb');
    await page.keyboard.press('p');
    await lookDown(page, 600, 1200, 9000);
    await click(page, 0, 0);
    await page.keyboard.type(`4',8'`);
    await page.keyboard.press('Enter');
    const [sheet] = await parts(page);
    expect(sheet!.dims.kind).toBe('sheet');
    expect(sheet!.dims.outline!.outer[2]!.x).toBeCloseTo(1219.2, 3);
    expect(sheet!.dims.outline!.outer[2]!.y).toBeCloseTo(2438.4, 3);
  });

  test('Escape steps back, then leaves the tool', async ({ page }) => {
    await open(page, '/?testhooks');
    await chooseItem(page, '2x4');
    await page.keyboard.press('p');
    await lookDown(page);
    await click(page, 0, 0);
    await expect(prompt(page)).toContainText('end point');
    await page.keyboard.press('Escape');
    await expect(prompt(page)).toContainText('start point');
    await page.keyboard.press('Escape');
    await expect(prompt(page)).toHaveCount(0);
  });
});

test.describe('snapping', () => {
  test('the cursor snaps to a corner and the tooltip names it', async ({ page }) => {
    await open(page, '/?testhooks');
    await chooseItem(page, 'modular brick');
    await page.keyboard.press('p');
    await lookDown(page, 0, 0, 1500);
    await click(page, 0, 0); // first brick, centred on the origin
    // second brick: hover just beside a corner of the first
    const brick = (await parts(page))[0]!;
    expect(brick).toBeTruthy();
    const corner = await screenAt(page, 100, 50, 0);
    await page.mouse.move(corner.x + 3, corner.y + 3);
    await expect(page.getByTestId('snap-tip')).toBeVisible();
    await expect(page.getByTestId('snap-tip')).toContainText(/Endpoint|Midpoint|Edge|Face|Center/);
    await page.mouse.click(corner.x + 3, corner.y + 3);
    expect(await parts(page)).toHaveLength(2);
  });

  test('holding Ctrl turns snapping off', async ({ page }) => {
    await open(page, '/?testhooks');
    await chooseItem(page, 'modular brick');
    await page.keyboard.press('p');
    await lookDown(page, 0, 0, 1500);
    await click(page, 0, 0);
    const corner = await screenAt(page, 100, 50, 0);
    await page.keyboard.down('Control');
    await page.mouse.move(corner.x + 3, corner.y + 3);
    await page.mouse.move(corner.x + 4, corner.y + 4);
    await expect(page.getByTestId('snap-tip')).toHaveCount(0);
    await page.keyboard.up('Control');
  });
});

test.describe('working plane', () => {
  test('placing on the face of a sheet puts the part on top of it', async ({ page }) => {
    await open(page, '/?testhooks');
    await chooseItem(page, 'osb');
    await page.keyboard.press('p');
    await lookDown(page, 600, 600, 5000);
    await click(page, 0, 0);
    await click(page, 1200, 1200);
    const [sheet] = await parts(page);
    const sheetTop = sheet!.transform.position.z + 11; // OSB 7/16" is about 11 mm

    await page.getByTestId('tool-plane').click();
    await expect(prompt(page)).toContainText('Click a face');
    await click(page, 600, 600, sheetTop);
    await expect(page.getByTestId('plane-label')).toContainText('top face');

    await chooseItem(page, 'modular brick');
    await page.keyboard.press('p');
    await click(page, 600, 600, sheetTop);
    const brick = (await parts(page)).find((p) => p.catalogItemId.includes('brick'))!;
    expect(brick.transform.position.z).toBeGreaterThan(sheetTop - 2);

    await page.getByTestId('plane-reset').click();
    await expect(page.getByTestId('plane-label')).toContainText('Level floor');
  });
});

test.describe('transform tools', () => {
  /** Exact positions: no snapping to the board's own corners and edges, no grid. */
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

  async function oneBoard(page: Page): Promise<string> {
    await chooseItem(page, '2x4');
    await page.keyboard.press('p');
    await lookDown(page, 600, 0, 5000);
    await click(page, 0, 0);
    await click(page, 1000, 0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const [board] = await parts(page);
    await page.evaluate(
      (id) =>
        (
          window as unknown as { __homecad: { selection: { select(i: unknown): void } } }
        ).__homecad.selection.select([{ kind: 'part', id }]),
      board!.id,
    );
    return board!.id;
  }

  test('move: two clicks, undoable', async ({ page }) => {
    await open(page, '/?testhooks');
    await oneBoard(page);
    await noSnaps(page);
    await page.keyboard.press('m');
    await expect(prompt(page)).toContainText('base point');
    await click(page, 0, 0);
    await click(page, 0, 800);
    const [board] = await parts(page);
    expect(board!.transform.position.y).toBeCloseTo(800, -1);
    await page.keyboard.press('Control+z');
    expect((await parts(page))[0]!.transform.position.y).toBeCloseTo(0, 0);
  });

  test('copy makes new parts and can be repeated', async ({ page }) => {
    await open(page, '/?testhooks');
    await oneBoard(page);
    await noSnaps(page);
    await page.keyboard.press('c');
    await click(page, 0, 0);
    await click(page, 0, 300);
    await click(page, 0, 600);
    expect(await parts(page)).toHaveLength(3);
  });

  test('rotate by a typed angle', async ({ page }) => {
    await open(page, '/?testhooks');
    await oneBoard(page);
    await noSnaps(page);
    await page.keyboard.press('r');
    await click(page, 0, 0);
    await page.keyboard.type('90');
    await page.keyboard.press('Enter');
    const [board] = await parts(page);
    const q = board!.transform.rotation;
    // a board that ran along +X now runs along +Y
    const dirY = 2 * (q.x * q.y + q.w * q.z);
    expect(dirY).toBeCloseTo(1, 3);
  });

  test('AC: a stud at 16" on center along an 8\' line gives 7 studs', async ({ page }) => {
    await open(page, '/?testhooks');
    await oneBoard(page);
    // exact marks: turn the 100 mm grid off so the clicks are not pulled to it
    await page.evaluate(() =>
      (
        window as unknown as { __homecadTools: { setGrid(n: number | null): void } }
      ).__homecadTools.setGrid(null),
    );
    await page.getByTestId('tool-layout').click();
    await click(page, 0, 0);
    // a click is only accurate to a pixel (a few mm here), so aim a little past 8' to land on the 7th mark
    await click(page, 2450, 0);
    await expect(prompt(page)).toContainText('spacing');
    await page.getByTestId('command-line').fill('16"');
    await page.keyboard.press('Enter');
    expect(await parts(page)).toHaveLength(7);
    await page.keyboard.press('Control+z');
    expect(await parts(page)).toHaveLength(1);
  });

  test('with nothing selected the tools say so', async ({ page }) => {
    await open(page, '/?testhooks');
    await page.getByTestId('tool-move').click();
    await expect(prompt(page)).toContainText('select the parts first');
  });
});

test.describe('fasteners', () => {
  test('drives a screw into a sheet and counts fasteners with a rule', async ({ page }) => {
    await open(page, '/?testhooks');
    await chooseItem(page, 'osb');
    await page.keyboard.press('p');
    await lookDown(page, 600, 600, 5000);
    await click(page, 0, 0);
    await click(page, 1200, 1200);
    const sheetTop = (await parts(page))[0]!.transform.position.z + 11;
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    await chooseItem(page, 'deck screw');
    await page.getByTestId('tool-fastener').click();
    await expect(prompt(page)).toContainText('click a surface');
    await click(page, 300, 300, sheetTop);
    const all = await parts(page);
    expect(all).toHaveLength(2);
    expect(all.find((p) => p.catalogItemId.includes('screw'))).toBeTruthy();

    // an implicit rule on the sheet: 2 screws per joint
    await page.getByTestId('tool-select').click();
    await page.evaluate(
      (id) =>
        (
          window as unknown as { __homecad: { selection: { select(i: unknown): void } } }
        ).__homecad.selection.select([{ kind: 'part', id }]),
      all[0]!.id,
    );
    const editor = page.getByTestId('fastening');
    await expect(editor).toBeVisible();
    await editor.getByRole('button', { name: 'Add' }).click();
    await expect
      .poll(
        async () => (await parts(page)).find((p) => p.id === all[0]!.id)!.fastening?.rules.length,
      )
      .toBe(1);
    await editor.getByRole('button', { name: 'Remove rule 1' }).click();
    await expect
      .poll(
        async () => (await parts(page)).find((p) => p.id === all[0]!.id)!.fastening?.rules.length,
      )
      .toBe(0);
  });
});

test('the Tools menu lists the tools with their keys', async ({ page }) => {
  await open(page);
  await page.getByRole('menuitem', { name: 'Tools', exact: true }).click();
  const menu = page.getByRole('menu', { name: 'Tools' });
  await expect(menu.getByRole('menuitem', { name: /^Place Part/ })).toContainText('P');
  await expect(menu.getByRole('menuitem', { name: /^Move/ })).toContainText('M');
  await menu.getByRole('menuitem', { name: /^Move/ }).click();
  await expect(page.getByTestId('tool-prompt')).toContainText('select the parts first');
});
