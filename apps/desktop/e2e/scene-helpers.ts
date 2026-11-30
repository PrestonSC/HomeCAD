import { expect, type Page } from '@playwright/test';

export const vp = (page: Page) => page.getByTestId('viewport-3d');
export const ULID = (n: number): string => String(n).padStart(26, '0');

/** Replaces the document's parts with a grid of bricks (`cols` wide, 300 mm apart); some owned by an assembly. */
export async function loadGrid(
  page: Page,
  count: number,
  cols: number,
  assemblyOf: (i: number) => number | null = () => null,
  zOf: (i: number) => number = () => 0,
) {
  await page.evaluate(
    ({ count, cols, assemblyOf, zOf }) => {
      type Doc = {
        phases: Array<{ id: string; kind: string }>;
        parts: Record<string, unknown>;
        assemblies: Record<string, unknown>;
      };
      const app = (
        window as unknown as {
          __homecad: { store: { getDoc(): Doc }; bus: { load(d: Doc): void } };
        }
      ).__homecad;
      const doc = app.store.getDoc();
      const phase = doc.phases.find((p) => p.kind === 'new')!.id;
      const pad = (n: number): string => String(n).padStart(26, '0');
      const assemblies: Record<string, unknown> = {};
      const owner = new Function('i', `return (${assemblyOf})(i)`) as (i: number) => number | null;
      const height = new Function('i', `return (${zOf})(i)`) as (i: number) => number;
      const parts: Record<string, unknown> = {};
      for (let i = 0; i < count; i++) {
        const a = owner(i);
        if (a !== null && !assemblies[pad(900000 + a)]) {
          const id = pad(900000 + a);
          assemblies[id] = {
            id,
            phaseCreatedId: phase,
            type: 'edging',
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
            position: { x: (i % cols) * 300, y: Math.floor(i / cols) * 300, z: height(i) },
            rotation: { x: 0, y: 0, z: 0, w: 1 },
          },
          dims: { kind: 'unit' },
          ops: [],
        };
      }
      app.bus.load({ ...doc, parts, assemblies });
    },
    { count, cols, assemblyOf: assemblyOf.toString(), zOf: zOf.toString() },
  );
}

/** Looks straight down at brick number `n` (1-based) from close up, so one brick is many pixels wide. */
export async function lookAt(page: Page, n: number, cols: number): Promise<void> {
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
export async function pointOf(
  page: Page,
  n: number,
  cols: number,
): Promise<{ x: number; y: number }> {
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

export const selection = (page: Page) =>
  page.evaluate(() => {
    const app = (
      window as unknown as { __homecad: { selection: { selection: { items: unknown[] } } } }
    ).__homecad;
    return app.selection.selection.items;
  });

/** Looks straight down at a point of the ground from `distance` mm, with no animation. */
export async function lookDown(page: Page, x = 0, y = 0, distance = 6000): Promise<void> {
  await page.evaluate(
    ({ x, y, distance }) => {
      const b = (
        window as unknown as {
          __homecadView: {
            viewport: { goTo(v: string, a: boolean): void; focusOn(t: unknown, d: number): void };
          };
        }
      ).__homecadView;
      b.viewport.goTo('top', false);
      b.viewport.focusOn({ x, y, z: 0 }, distance);
    },
    { x, y, distance },
  );
  await expect(vp(page)).toHaveAttribute('data-view', 'top');
}

/** The page position of a world point. */
export async function screenAt(
  page: Page,
  x: number,
  y: number,
  z = 0,
): Promise<{ x: number; y: number }> {
  const p = await page.evaluate(
    (w) =>
      (
        window as unknown as {
          __homecadView: {
            viewport: { screenPointOf(w: unknown): { x: number; y: number } | null };
          };
        }
      ).__homecadView.viewport.screenPointOf(w),
    { x, y, z },
  );
  expect(p).not.toBeNull();
  return p!;
}

export const parts = (page: Page) =>
  page.evaluate(
    () =>
      Object.values(
        (
          window as unknown as {
            __homecad: { store: { getDoc(): { parts: Record<string, unknown> } } };
          }
        ).__homecad.store.getDoc().parts,
      ) as Array<{
        id: string;
        catalogItemId: string;
        dims: {
          kind: string;
          length?: number;
          outline?: { outer: Array<{ x: number; y: number }> };
        };
        transform: {
          position: { x: number; y: number; z: number };
          rotation: { x: number; y: number; z: number; w: number };
        };
        fastening?: { rules: unknown[] };
      }>,
  );

/** Chooses a catalog item for placing, the way a user does: search, then double-click. */
export async function chooseItem(page: Page, query: string, nth = 0): Promise<void> {
  await page.getByRole('tab', { name: 'Catalog' }).click();
  await page.getByTestId('catalog-search').fill(query);
  await page.getByTestId('panel-catalog').locator('.catalog-item').nth(nth).dblclick();
}

export const docParts = (page: Page) =>
  page.evaluate(() => {
    const d = (
      window as unknown as {
        __homecad: {
          store: { getDoc(): { parts: Record<string, unknown>; groups: Record<string, unknown> } };
        };
      }
    ).__homecad.store.getDoc();
    return {
      parts: Object.values(d.parts) as Array<{
        id: string;
        groupId?: string;
        hidden?: boolean;
        ops: Array<{ op: string }>;
        dims: { kind: string; length?: number };
        catalogItemId: string;
      }>,
      groups: Object.values(d.groups) as Array<{
        id: string;
        name?: string;
        memberIds: string[];
        componentId?: string;
        meta?: { component?: string };
      }>,
    };
  });

export async function selectionHook(page: Page, ids: string[]): Promise<void> {
  await page.evaluate(
    (list) =>
      (
        window as unknown as { __homecad: { selection: { select(i: unknown, m?: string): void } } }
      ).__homecad.selection.select(
        list.map((id) => ({ kind: 'part', id })),
        'replace',
      ),
    ids,
  );
}
