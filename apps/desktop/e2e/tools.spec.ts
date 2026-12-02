import { expect, test, type Page } from '@playwright/test';
import { open, pickTool } from './helpers';
import { chooseItem, lookDown, parts, screenAt } from './scene-helpers';

const prompt = (page: Page) => page.getByTestId('tool-prompt');
const commandLine = (page: Page) => page.getByTestId('command-line');

async function click(page: Page, x: number, y: number, z = 0): Promise<void> {
  const p = await screenAt(page, x, y, z);
  await page.mouse.click(p.x, p.y);
}
/** The first click of a board or sheet you size yourself (a plain click puts a whole one down). */
async function sizedClick(page: Page, x: number, y: number, z = 0): Promise<void> {
  const p = await screenAt(page, x, y, z);
  await page.keyboard.down('Shift');
  await page.mouse.click(p.x, p.y);
  await page.keyboard.up('Shift');
}
async function move(page: Page, x: number, y: number, z = 0): Promise<void> {
  const p = await screenAt(page, x, y, z);
  await page.mouse.move(p.x, p.y);
}

/** Points land exactly where they are clicked: no snapping to edges, corners or the grid. */
async function freePoints(page: Page): Promise<void> {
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

test.describe('place part', () => {
  test('a brick with one click, undoable', async ({ page }) => {
    await open(page, '/?testhooks');
    await chooseItem(page, 'modular brick');
    await freePoints(page);
    await page.keyboard.press('p');
    await expect(prompt(page)).toContainText('click where it goes');
    await lookDown(page);
    await click(page, 500, 300);
    const placed = await parts(page);
    expect(placed).toHaveLength(1);
    expect(placed[0]!.catalogItemId).toContain('brick');
    // free placement: within a pixel or two (about 13 mm at this zoom) of the click
    expect(Math.abs(placed[0]!.transform.position.x - 500)).toBeLessThan(25);
    expect(Math.abs(placed[0]!.transform.position.y - 300)).toBeLessThan(25);
    await page.keyboard.press('Control+z');
    expect(await parts(page)).toHaveLength(0);
  });

  test('AC: a 2x4 from two clicks, and one with a typed length: 3\' 6" is exact', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await chooseItem(page, '2x4');
    await freePoints(page);
    await page.keyboard.press('p');
    await lookDown(page);
    await sizedClick(page, 0, 0);
    await click(page, 1200, 0);
    let all = await parts(page);
    expect(all).toHaveLength(1);
    expect(Math.abs((all[0]!.dims.length ?? 0) - 1200)).toBeLessThan(25);

    await sizedClick(page, 0, 500);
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
    await sizedClick(page, 0, 0);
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
    await sizedClick(page, 0, 0);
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
    await sizedClick(page, 0, 0);
    await expect(prompt(page)).toContainText('end point');
    await page.keyboard.press('Escape');
    await expect(prompt(page)).toContainText('put one down');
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
    await sizedClick(page, 0, 0);
    await click(page, 1200, 1200);
    const [sheet] = await parts(page);
    const sheetTop = sheet!.transform.position.z + 11; // OSB 7/16" is about 11 mm

    await pickTool(page, 'plane');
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
    await sizedClick(page, 0, 0);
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
    await sizedClick(page, 0, 0);
    await click(page, 0, 800);
    const [board] = await parts(page);
    // a pixel is about 10 mm at this zoom: within a pixel or two of the 800 that was meant
    expect(Math.abs(board!.transform.position.y - 800)).toBeLessThan(20);
    await page.keyboard.press('Control+z');
    expect((await parts(page))[0]!.transform.position.y).toBeCloseTo(0, 0);
  });

  test('copy makes new parts and can be repeated', async ({ page }) => {
    await open(page, '/?testhooks');
    await oneBoard(page);
    await noSnaps(page);
    await page.keyboard.press('c');
    await sizedClick(page, 0, 0);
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
    await pickTool(page, 'layout');
    await sizedClick(page, 0, 0);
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
    await pickTool(page, 'move');
    await expect(prompt(page)).toContainText('select what to move first');
  });
});

test.describe('fasteners', () => {
  test('drives a screw into a sheet and counts fasteners with a rule', async ({ page }) => {
    await open(page, '/?testhooks');
    await chooseItem(page, 'osb');
    await page.keyboard.press('p');
    await lookDown(page, 600, 600, 5000);
    await sizedClick(page, 0, 0);
    await click(page, 1200, 1200);
    const sheetTop = (await parts(page))[0]!.transform.position.z + 11;
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    await chooseItem(page, 'deck screw');
    await pickTool(page, 'fastener');
    await expect(prompt(page)).toContainText('click a surface');
    await click(page, 300, 300, sheetTop);
    const all = await parts(page);
    expect(all).toHaveLength(2);
    expect(all.find((p) => p.catalogItemId.includes('screw'))).toBeTruthy();

    // an implicit rule on the sheet: 2 screws per joint
    await pickTool(page, 'select');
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

test('the tools live on the toolbar, not in a second Tools menu, and keep their keys', async ({
  page,
}) => {
  await open(page);
  await expect(page.getByRole('menuitem', { name: 'Tools', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /^Modify/ }).click();
  await page.getByRole('menuitem', { name: /^Move/ }).click();
  await expect(page.getByTestId('tool-prompt')).toContainText('select what to move first');
  await page.keyboard.press('Escape');
  await page.keyboard.press('m');
  await expect(page.getByTestId('tool-prompt')).toContainText('select what to move first');
});

test.describe('cuts on parts', () => {
  async function exact(page: Page): Promise<void> {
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
  async function twoCrossing(page: Page): Promise<void> {
    await chooseItem(page, '2x4');
    await page.keyboard.press('p');
    await lookDown(page, 1000, 0, 6000);
    await exact(page);
    await sizedClick(page, 0, 0);
    await click(page, 2000, 0);
    await sizedClick(page, 800, -800);
    await click(page, 1400, 800);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  }

  test('miter an end: click near it, type the angle', async ({ page }) => {
    await open(page, '/?testhooks');
    await chooseItem(page, '2x4');
    await page.keyboard.press('p');
    await lookDown(page, 600, 0, 4000);
    await exact(page);
    await sizedClick(page, 0, 0);
    await click(page, 1200, 0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await pickTool(page, 'miter');
    // the board is only pickable once its mesh is ready, so click until the tool has it
    await expect(async () => {
      await click(page, 1100, 0, 38);
      await expect(page.getByTestId('tool-prompt')).toContainText('angle', { timeout: 500 });
    }).toPass({ timeout: 10_000 });
    await commandLine(page).fill('45');
    await commandLine(page).press('Enter');
    const [board] = (await parts(page)) as unknown as Array<{
      ops: Array<{ op: string; end?: string; angle?: number }>;
    }>;
    expect(board!.ops[0]).toMatchObject({ op: 'miter', end: 'end' });
    expect(board!.ops[0]!.angle).toBeCloseTo(Math.PI / 4, 6);
    await page.keyboard.press('Control+z');
    expect(((await parts(page)) as unknown as Array<{ ops: unknown[] }>)[0]!.ops).toHaveLength(0);
  });

  test('AC: trim a board against an angled board gives a cut plane, and undo takes it back', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await twoCrossing(page);
    const all = (await parts(page)) as unknown as Array<{
      id: string;
      dims: { length: number };
      transform: {
        position: { x: number; y: number; z: number };
        rotation: { x: number; y: number; z: number; w: number };
      };
    }>;
    const [a, b] = [...all].sort((p, q) => q.dims.length - p.dims.length) as [
      (typeof all)[number],
      (typeof all)[number],
    ];
    await pickTool(page, 'trim');
    await click(page, 1800, 0, 38); // the long board, near its far end
    await expect(page.getByTestId('tool-prompt')).toContainText('face of the other part');

    // the angled board's side that looks back toward the long board's start. From above you cannot click a side, so give the
    // tool the hit a click there would have made (the side face's middle and its outward normal)
    const q = b.transform.rotation;
    const yaw = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
    const along = { x: Math.cos(yaw), y: Math.sin(yaw) };
    const left = { x: Math.sin(yaw), y: -Math.cos(yaw) }; // local −Y in the plan
    const half = 44.45;
    const mid = {
      x: b.transform.position.x + (along.x * b.dims.length) / 2,
      y: b.transform.position.y + (along.y * b.dims.length) / 2,
    };
    // whichever side faces the start of the long board
    const sign = left.x < 0 ? 1 : -1;
    const point = { x: mid.x + sign * left.x * half, y: mid.y + sign * left.y * half, z: 19.05 };
    const normal = { x: sign * left.x, y: sign * left.y, z: 0 };
    await page.evaluate(
      ({ id, point, normal, face }) => {
        const w = window as unknown as {
          __homecadTools: { click(i: unknown): void };
          __homecadView: { partsById(): Map<string, unknown> };
        };
        w.__homecadTools.click({
          point,
          snap: null,
          shift: false,
          ctrl: false,
          alt: false,
          hit: { part: w.__homecadView.partsById().get(id), point, normal, face },
        });
      },
      { id: b.id, point, normal, face: sign > 0 ? 'left' : 'right' },
    );
    const ops = async () =>
      ((await parts(page)) as unknown as Array<{ id: string; ops: Array<{ op: string }> }>)
        .find((p) => p.id === a.id)!
        .ops.map((o) => o.op);
    expect(await ops()).toEqual(['cutPlane']);
    await page.keyboard.press('Control+z');
    expect(await ops()).toEqual([]);
  });
});

test('a part with a cut is drawn with the cut: the exact shape arrives from the worker', async ({
  page,
}) => {
  await open(page, '/?testhooks');
  await chooseItem(page, '2x4');
  await page.keyboard.press('p');
  await lookDown(page, 600, 0, 4000);
  await page.evaluate(() => {
    const t = (
      window as unknown as {
        __homecadTools: { setSnaps(s: Set<string>): void; setGrid(n: null): void };
      }
    ).__homecadTools;
    t.setSnaps(new Set());
    t.setGrid(null);
  });
  await sizedClick(page, 0, 0);
  await click(page, 1200, 0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('viewport-3d')).toHaveAttribute('data-pending-shapes', '0');
  await pickTool(page, 'miter');
  // the board is only pickable once its mesh is ready, so click until the tool has it
  await expect(async () => {
    await click(page, 1100, 0, 38);
    await expect(page.getByTestId('tool-prompt')).toContainText('angle', { timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await commandLine(page).fill('45');
  await commandLine(page).press('Enter');
  // the cut part shows its uncut shape at once, then the exact one: no stand-in is left over
  await expect(page.getByTestId('viewport-3d')).toHaveAttribute('data-pending-shapes', '0', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('viewport-3d')).toHaveAttribute('data-parts', '1');
});
