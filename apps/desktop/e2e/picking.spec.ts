import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const vp = (page: Page) => page.getByTestId('viewport-3d');
const ULID = (n: number): string => String(n).padStart(26, '0');

/** Replaces the document's parts with a grid of bricks (`cols` wide, 300 mm apart); some owned by an assembly. */
async function loadGrid(
  page: Page,
  count: number,
  cols: number,
  assemblyOf: (i: number) => number | null = () => null,
) {
  await page.evaluate(
    ({ count, cols, assemblyOf }) => {
      type Doc = {
        phases: Array<{ id: string }>;
        parts: Record<string, unknown>;
        assemblies: Record<string, unknown>;
      };
      const app = (
        window as unknown as {
          __homecad: { store: { getDoc(): Doc }; bus: { load(d: Doc): void } };
        }
      ).__homecad;
      const doc = app.store.getDoc();
      const phase = doc.phases[0]!.id;
      const pad = (n: number): string => String(n).padStart(26, '0');
      const assemblies: Record<string, unknown> = {};
      const owner = new Function('i', `return (${assemblyOf})(i)`) as (i: number) => number | null;
      const parts: Record<string, unknown> = {};
      for (let i = 0; i < count; i++) {
        const a = owner(i);
        if (a !== null && !assemblies[pad(900000 + a)]) {
          const id = pad(900000 + a);
          assemblies[id] = {
            id,
            phaseCreatedId: phase,
            type: 'wall',
            typeVersion: 1,
            host: { kind: 'site' },
            placement: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } },
            params: {},
            relations: [],
            overrides: {},
          };
        }
        parts[pad(i + 1)] = {
          id: pad(i + 1),
          phaseCreatedId: phase,
          catalogItemId: 'masonry.brick.modular',
          ...(a !== null ? { ownerAssemblyId: pad(900000 + a) } : {}),
          transform: {
            position: { x: (i % cols) * 300, y: Math.floor(i / cols) * 300, z: 0 },
            rotation: { x: 0, y: 0, z: 0, w: 1 },
          },
          dims: { kind: 'unit' },
          ops: [],
        };
      }
      app.bus.load({ ...doc, parts, assemblies });
    },
    { count, cols, assemblyOf: assemblyOf.toString() },
  );
}

/** Looks straight down at brick number `n` (1-based) from close up, so one brick is many pixels wide. */
async function lookAt(page: Page, n: number, cols: number): Promise<void> {
  const i = n - 1;
  await page.evaluate(
    ({ x, y }) => {
      const b = (
        window as unknown as {
          __homecadView: {
            viewport: { goTo(v: string, a: boolean): void; focusOn(t: unknown, d: number): void };
          };
        }
      ).__homecadView;
      b.viewport.goTo('top', false);
      b.viewport.focusOn({ x, y, z: 0 }, 1500);
    },
    { x: (i % cols) * 300, y: Math.floor(i / cols) * 300 },
  );
  await expect(vp(page)).toHaveAttribute('data-view', 'top');
}

/** The page position of the centre of brick `n`. */
async function pointOf(page: Page, n: number, cols: number): Promise<{ x: number; y: number }> {
  const i = n - 1;
  const p = await page.evaluate(
    ({ x, y }) => {
      const b = (
        window as unknown as {
          __homecadView: {
            viewport: { screenPointOf(w: unknown): { x: number; y: number } | null };
          };
        }
      ).__homecadView;
      return b.viewport.screenPointOf({ x, y, z: 30 });
    },
    { x: (i % cols) * 300, y: Math.floor(i / cols) * 300 },
  );
  expect(p).not.toBeNull();
  return p!;
}

const selection = (page: Page) =>
  page.evaluate(() => {
    const app = (
      window as unknown as { __homecad: { selection: { selection: { items: unknown[] } } } }
    ).__homecad;
    return app.selection.selection.items;
  });

test.describe('picking and selection', () => {
  test('clicking a part selects it; empty space clears', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 9, 3);
    await expect(vp(page)).toHaveAttribute('data-parts', '9');
    await lookAt(page, 5, 3);
    const p = await pointOf(page, 5, 3);
    await page.mouse.click(p.x, p.y);
    expect(await selection(page)).toEqual([{ kind: 'part', id: ULID(5) }]);
    await expect(vp(page)).toHaveAttribute('data-outlines', '1');

    await page.mouse.click(p.x + 10, p.y - 250); // well outside the brick
    expect(await selection(page)).toEqual([]);
    await expect(vp(page)).toHaveAttribute('data-outlines', '0');
  });

  test('shift-click adds and removes; Escape clears', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 9, 3);
    await lookAt(page, 5, 3);
    const a = await pointOf(page, 5, 3);
    const b = await pointOf(page, 6, 3);
    await page.mouse.click(a.x, a.y);
    await page.keyboard.down('Shift');
    await page.mouse.click(b.x, b.y);
    expect(await selection(page)).toHaveLength(2);
    await page.mouse.click(b.x, b.y);
    await page.keyboard.up('Shift');
    expect(await selection(page)).toEqual([{ kind: 'part', id: ULID(5) }]);
    await page.keyboard.press('Escape');
    expect(await selection(page)).toEqual([]);
  });

  test('hovering outlines the part under the cursor without selecting it', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 9, 3);
    await lookAt(page, 5, 3);
    const p = await pointOf(page, 5, 3);
    await page.mouse.move(p.x - 40, p.y - 200);
    await page.mouse.move(p.x, p.y);
    await expect(vp(page)).toHaveAttribute('data-hover', ULID(5));
    await expect(vp(page)).toHaveAttribute('data-outlines', '1');
    expect(await selection(page)).toEqual([]);
    await page.mouse.move(p.x, p.y - 250);
    await expect(vp(page)).toHaveAttribute('data-hover', '');
    await expect(vp(page)).toHaveAttribute('data-outlines', '0');
  });

  test('click selects the assembly; Tab drills into the part under the cursor, Shift+Tab goes back', async ({
    page,
  }) => {
    await open(page, '/?testhooks');
    // bricks 1–4 belong to one wall, 5–9 are loose
    await loadGrid(page, 9, 3, (i) => (i < 4 ? 1 : null));
    await lookAt(page, 2, 3);
    const p = await pointOf(page, 2, 3);
    await page.mouse.click(p.x, p.y);
    expect(await selection(page)).toEqual([{ kind: 'assembly', id: ULID(900001) }]);
    await expect(vp(page)).toHaveAttribute('data-outlines', '4'); // the whole wall

    await page.keyboard.press('Tab');
    expect(await selection(page)).toEqual([{ kind: 'part', id: ULID(2) }]);
    // the cursor is still over the wall, so its hover outline shows too; move away to see only the selection
    await page.mouse.move(p.x, p.y - 250);
    await expect(vp(page)).toHaveAttribute('data-outlines', '1');

    await page.keyboard.press('Shift+Tab');
    expect(await selection(page)).toEqual([{ kind: 'assembly', id: ULID(900001) }]);
  });

  test('AC: click picks the right instance among 50,000 parts', async ({ page }) => {
    test.setTimeout(180_000);
    await open(page, '/?testhooks');
    const cols = 250;
    await loadGrid(page, 50_000, cols);
    await expect(vp(page)).toHaveAttribute('data-parts', '50000', { timeout: 60_000 });
    await expect(vp(page)).toHaveAttribute('data-batches', '1');
    for (const n of [1, 31_337, 49_999, 25_000]) {
      await lookAt(page, n, cols);
      const p = await pointOf(page, n, cols);
      await page.mouse.click(p.x, p.y);
      expect(await selection(page), `brick ${n}`).toEqual([{ kind: 'part', id: ULID(n) }]);
    }
    // a neighbour is a different part
    await lookAt(page, 31_337, cols);
    const next = await pointOf(page, 31_338, cols);
    await page.mouse.click(next.x, next.y);
    expect(await selection(page)).toEqual([{ kind: 'part', id: ULID(31_338) }]);
  });

  test('dragging to orbit does not select', async ({ page }) => {
    await open(page, '/?testhooks');
    await loadGrid(page, 9, 3);
    await lookAt(page, 5, 3);
    const p = await pointOf(page, 5, 3);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(p.x + 30, p.y, { steps: 3 });
    await page.mouse.up({ button: 'middle' });
    expect(await selection(page)).toEqual([]);
  });
});
