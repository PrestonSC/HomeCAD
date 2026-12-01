/* eslint-disable @typescript-eslint/no-explicit-any -- these tests reach into the app through the test hook */
import { expect, test, type Page } from '@playwright/test';
import { open, pickTool } from './helpers';

const IN = 25.4;

/** Adds the 12' × 16' reference deck through the real command bus, the way the creation tool will. */
async function addDeck(page: Page, params: Record<string, unknown> = {}): Promise<string> {
  return page.evaluate(
    ({ params, IN }) => {
      type App = {
        store: { getDoc(): { phases: Array<{ id: string; kind: string }> } };
        bus: { dispatch(c: unknown): { ok: boolean; error?: { message: string } } };
      };
      const app = (window as unknown as { __homecad: App }).__homecad;
      const phase = app.store.getDoc().phases.find((p) => p.kind === 'new')!.id;
      const id = '01JE5HC0DEDECK00000000000A';
      const r = app.bus.dispatch({
        type: 'assembly.create',
        payload: {
          assembly: {
            id,
            type: 'deck',
            name: 'Back deck',
            typeVersion: 1,
            phaseCreatedId: phase,
            host: { kind: 'site' },
            placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            params: {
              outline: {
                outer: [
                  { x: 0, y: 0 },
                  { x: 192 * IN, y: 0 },
                  { x: 192 * IN, y: 144 * IN },
                  { x: 0, y: 144 * IN },
                ],
              },
              height: 36 * IN,
              ...params,
            },
            relations: [],
            overrides: {},
          },
        },
      });
      if (!r.ok) throw new Error(r.error?.message);
      return id;
    },
    { params, IN },
  );
}

const vp = (page: Page) => page.getByTestId('viewport-3d');

test.describe('assemblies', () => {
  test('a deck assembly is drawn, listed for purchase and changes with its parameters', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await addDeck(page);
    // the viewport shows the generated parts (joists, decking, posts, tubes…): well over a hundred
    await expect
      .poll(async () => Number(await vp(page).getAttribute('data-parts')), { timeout: 15_000 })
      .toBeGreaterThan(60);
    await page.getByRole('tab', { name: 'Material List' }).click();
    const panel = page.getByTestId('panel-materials');
    await expect(panel).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
    await expect(panel.locator('tr[data-line^="decking.pt.5_4x6"]').first()).toBeVisible();
    await expect(panel.locator('tr[data-line^="pt-lumber.gc.2x8"]').first()).toBeVisible();

    const before = Number(await vp(page).getAttribute('data-parts'));
    // a wider deck: more joists and boards, and the viewport follows
    await page.evaluate(() => {
      const app = (window as unknown as { __homecad: { bus: { dispatch(c: unknown): unknown } } })
        .__homecad;
      app.bus.dispatch({
        type: 'assembly.updateParams',
        payload: {
          id: '01JE5HC0DEDECK00000000000A',
          patch: {
            outline: {
              outer: [
                { x: 0, y: 0 },
                { x: 240 * 25.4, y: 0 },
                { x: 240 * 25.4, y: 144 * 25.4 },
                { x: 0, y: 144 * 25.4 },
              ],
            },
          },
        },
      });
    });
    await expect
      .poll(async () => Number(await vp(page).getAttribute('data-parts')))
      .toBeGreaterThan(before);
  });

  test('a bad parameter is a problem in the Problems panel, and the deck stays', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    const id = await addDeck(page);
    await page.evaluate((id) => {
      const app = (window as unknown as { __homecad: { bus: { dispatch(c: unknown): unknown } } })
        .__homecad;
      app.bus.dispatch({ type: 'assembly.updateParams', payload: { id, patch: { height: -5 } } });
    }, id);
    await page.getByRole('tab', { name: 'Problems' }).click();
    await expect(page.getByTestId('panel-problems')).toContainText(/height/i, { timeout: 15_000 });
    // the deck is still there (the last good result is kept)
    expect(Number(await vp(page).getAttribute('data-parts'))).toBeGreaterThan(60);
  });
});

test.describe('drawing assemblies', () => {
  const type = async (page: Page, text: string) => {
    await page.getByTestId('command-line').fill(text);
    await page.keyboard.press('Enter');
  };
  const parts = async (page: Page) => Number(await vp(page).getAttribute('data-parts'));

  test('draw a deck, add stairs and a railing, edit it, and see the list of what to buy', async ({
    page,
  }) => {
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

    // a deck: two corners, typed
    await pickTool(page, 'build-deck');
    await type(page, '0,0');
    await type(page, "16',12'");
    await expect(page.getByTestId('params-form')).toBeVisible();
    await expect(page.getByTestId('param-outline-width')).toHaveValue("16'");
    await expect.poll(() => parts(page), { timeout: 15_000 }).toBeGreaterThan(60);
    const deckParts = await parts(page);

    // the parameters are editable: a lower deck, wider by a foot
    await page.getByTestId('param-height').fill('24"');
    await page.keyboard.press('Enter');
    await page.getByTestId('param-outline-width').fill("17'");
    await page.keyboard.press('Enter');
    await expect.poll(() => parts(page)).toBeGreaterThan(deckParts);

    // stairs take their rise from the selected deck
    await pickTool(page, 'build-stair');
    await type(page, "17',2'");
    await type(page, "10'");
    await expect(page.getByTestId('properties-assembly')).toContainText('stair');
    const stairParts = await parts(page);
    expect(stairParts).toBeGreaterThan(deckParts);

    // a railing along the deck's edge: select the deck first, then draw
    await page.evaluate(() => {
      const app = (
        window as unknown as {
          __homecad: {
            store: { getDoc(): { assemblies: Record<string, { type: string }> } };
            selection: { select(items: unknown[], mode: string): void };
          };
        }
      ).__homecad;
      const deck = Object.entries(app.store.getDoc().assemblies).find(
        ([, a]) => a.type === 'deck',
      )![0];
      app.selection.select([{ kind: 'assembly', id: deck }], 'replace');
    });
    await pickTool(page, 'build-railing');
    await type(page, "0,12'");
    await type(page, "17',12'");
    await page.evaluate(() =>
      (window as unknown as { __homecadTools: { confirm(): void } }).__homecadTools.confirm(),
    );
    await expect.poll(() => parts(page)).toBeGreaterThan(stairParts);

    // what to buy
    await page.getByRole('tab', { name: 'Material List' }).click();
    const panel = page.getByTestId('panel-materials');
    await expect(panel).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
    for (const item of [
      'decking.pt.5_4x6',
      'pt-lumber.gc.2x12',
      'pt-lumber.gc.2x2',
      'pt-lumber.gc.6x6',
    ])
      await expect(panel.locator(`tr[data-line^="${item}"]`).first()).toBeVisible();
  });

  test('the tool prompts, refuses a tiny deck, and Escape leaves it', async ({ page }) => {
    await open(page, '/?testhooks');
    await pickTool(page, 'build-deck');
    await expect(page.getByTestId('tool-prompt')).toContainText('click a corner');
    await type(page, '0,0');
    await expect(page.getByTestId('tool-prompt')).toContainText('opposite corner');
    await type(page, '2",2"');
    await expect(page.getByTestId('tool-error')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('tool-prompt')).toHaveCount(0);
  });

  test('a part of the deck can be hidden, and the edit is listed and can be reset', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await addDeck(page);
    await expect.poll(() => parts(page), { timeout: 15_000 }).toBeGreaterThan(60);
    const before = await parts(page);
    await page.evaluate(() => {
      const app = (
        window as unknown as {
          __homecad: { selection: { select(items: unknown[], mode: string): void } };
        }
      ).__homecad;
      app.selection.select(
        [{ kind: 'generatedPart', assemblyId: '01JE5HC0DEDECK00000000000A', roleKey: 'joists/3' }],
        'replace',
      );
    });
    await page.getByTestId('generated-hide').click();
    await expect.poll(() => parts(page)).toBe(before - 1);
    // the assembly lists the edit
    await page.evaluate(() => {
      const app = (
        window as unknown as {
          __homecad: { selection: { select(items: unknown[], mode: string): void } };
        }
      ).__homecad;
      app.selection.select([{ kind: 'assembly', id: '01JE5HC0DEDECK00000000000A' }], 'replace');
    });
    await expect(page.getByTestId('assembly-edits')).toContainText('joists/3');
    await page.getByTestId('edit-reset').click();
    await expect.poll(() => parts(page)).toBe(before);
    // explode turns the deck into ordinary parts, as one undo step
    await page.getByTestId('assembly-explode').click();
    await expect(page.getByTestId('panel-properties')).toContainText('Nothing selected');
    await expect.poll(() => parts(page)).toBe(before);
    await page.keyboard.press('Control+z');
    await expect.poll(() => parts(page)).toBe(before);
  });

  test('fasteners can be drawn on the selection or on everything, and stay out of the way of picking', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    await addDeck(page);
    await expect.poll(() => parts(page), { timeout: 15_000 }).toBeGreaterThan(60);
    const plain = await parts(page);
    const setMode = (mode: string) =>
      page.evaluate(
        (mode) =>
          (
            window as unknown as { __homecad: { setFastenerMode(m: string): void } }
          ).__homecad.setFastenerMode(mode),
        mode,
      );
    // nothing is selected: the "selection" mode draws nothing extra
    await setMode('selection');
    await expect.poll(() => parts(page)).toBe(plain);
    await page.evaluate(() => {
      const app = (
        window as unknown as {
          __homecad: { selection: { select(items: unknown[], mode: string): void } };
        }
      ).__homecad;
      app.selection.select([{ kind: 'assembly', id: '01JE5HC0DEDECK00000000000A' }], 'replace');
    });
    await expect.poll(() => parts(page)).toBeGreaterThan(plain + 50);
    const selected = await parts(page);
    await setMode('all');
    await expect.poll(() => parts(page)).toBe(selected);
    await setMode('off');
    await expect.poll(() => parts(page)).toBe(plain);
  });
});

test.describe('walls', () => {
  test('a floor on top of the walls is one click, with no level needed', async ({ page }) => {
    const type = async (text: string) => {
      await page.getByTestId('command-line').fill(text);
      await page.keyboard.press('Enter');
    };
    await open(page, '/?testhooks');
    await pickTool(page, 'build-wall');
    for (const pt of ['0,0', "12',0", "12',10'", "0,10'", '0,0']) await type(pt);
    await page.keyboard.press('Escape');
    const walls = () =>
      page.evaluate(() =>
        Object.values((window as any).__homecad.store.getDoc().assemblies)
          .filter((a: any) => a.type === 'wall')
          .map((a: any) => a.id),
      );
    await expect.poll(async () => (await walls()).length).toBe(4);
    await page.evaluate(
      (ids) => {
        (window as any).__homecad.selection.select(
          (ids as string[]).map((id) => ({ kind: 'assembly', id })),
          'replace',
        );
      },
      await walls(),
    );
    await page.evaluate((ids) => (window as any).__homecad.buildFloorOnWalls(ids), await walls());
    const floor = await page.evaluate(() =>
      Object.values((window as any).__homecad.store.getDoc().assemblies).find(
        (a: any) => a.type === 'floor',
      ),
    );
    expect(floor).toBeTruthy();
    expect((floor as any).placement.position.z).toBeGreaterThan(2400);
    expect((floor as any).params.outline.outer).toHaveLength(4);
  });
  test('draw a room, put in a door and a window, and see the framing, sheets and fixtures on the list', async ({
    page,
  }) => {
    const type = async (text: string) => {
      await page.getByTestId('command-line').fill(text);
      await page.keyboard.press('Enter');
    };
    await open(page, '/?testhooks');
    await pickTool(page, 'build-wall');
    for (const pt of ['0,0', "16',0", "16',12'", "0,12'", '0,0']) await type(pt);
    await expect
      .poll(async () => Number(await vp(page).getAttribute('data-parts')), { timeout: 15_000 })
      .toBeGreaterThan(100);
    const walls = await page.evaluate(() =>
      Object.values(
        (
          window as unknown as {
            __homecad: {
              store: { getDoc(): { assemblies: Record<string, { id: string; type: string }> } };
            };
          }
        ).__homecad.store.getDoc().assemblies,
      )
        .filter((a) => a.type === 'wall')
        .map((a) => a.id),
    );
    expect(walls).toHaveLength(4);
    // a door and a window, placed as a click on the wall would (the viewport hands the tool the wall's part and the point)
    for (const [tool, x] of [
      ['build-door', 2000],
      ['build-window', 3700],
    ] as const) {
      await pickTool(page, tool);
      await page.evaluate(
        ({ wall, x }) => {
          (
            window as unknown as { __homecadTools: { click(i: unknown): void } }
          ).__homecadTools.click({
            point: { x, y: 0, z: 500 },
            snap: null,
            shift: false,
            ctrl: false,
            alt: false,
            hit: {
              part: { id: `${wall}#studs/field/3` },
              point: { x, y: 0, z: 500 },
              normal: { x: 0, y: -1, z: 0 },
              face: 'front',
            },
          });
        },
        { wall: walls[0]!, x },
      );
    }
    await page.getByRole('tab', { name: 'Material List' }).click();
    const panel = page.getByTestId('panel-materials');
    await expect(panel).toHaveAttribute('data-status', 'ready', { timeout: 15_000 });
    for (const item of [
      'lumber.spf.2x4',
      'lumber.spf.2x8',
      'drywall.regular.1_2',
      'door.prehung.interior-36x80',
      'window.vinyl.36x36',
    ])
      await expect(panel.locator(`tr[data-line^="${item}"]`).first()).toBeVisible();
    // the drywall is cut round the openings: the Cut List shows sheets
    await page.getByRole('tab', { name: 'Cut List' }).click();
    await expect(page.getByTestId('cut-sheet').first()).toBeVisible();
  });
});
