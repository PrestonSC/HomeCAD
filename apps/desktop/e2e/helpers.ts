import { expect, type Page } from '@playwright/test';

/** Opens the app and waits until the shell is really there: the page loads before the app finishes starting, so keys pressed too early are lost. */
export async function open(page: Page, url = '/'): Promise<void> {
  await page.goto(url);
  await page.getByTestId('shell').waitFor();
}

/** Click a menu and choose an item by its visible text. */
export async function chooseMenu(page: Page, menu: string, item: string | RegExp): Promise<void> {
  await page.getByRole('menuitem', { name: menu, exact: true }).click();
  await page.getByRole('menu', { name: menu }).getByRole('menuitem', { name: item }).click();
}

/** Renames the project the way a user does: F2, type, Enter. */
export async function rename(page: Page, name: string): Promise<void> {
  await page.keyboard.press('F2');
  await page.getByTestId('project-name-input').fill(name);
  await page.keyboard.press('Enter');
}

/** Writes an app file straight into the browser adapter's IndexedDB store (what the desktop app keeps in its data folder). */
export async function writeAppFile(page: Page, name: string, text: string): Promise<void> {
  await page.evaluate(
    async ({ name, text }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open('homecad', 1);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(new TextEncoder().encode(text), `app:${name}`);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { name, text },
  );
}

export const width = async (page: Page, testId: string): Promise<number> =>
  (await page.getByTestId(testId).boundingBox())!.width;
export const height = async (page: Page, testId: string): Promise<number> =>
  (await page.getByTestId(testId).boundingBox())!.height;

/** Drag a splitter by (dx, dy) pixels with the mouse. */
export async function drag(page: Page, testId: string, dx: number, dy = 0): Promise<void> {
  const box = (await page.getByTestId(testId).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

/**
 * Chooses a tool: tools live in drop-down menus on the tool bar, so open the one that holds it first.
 * `Select` is on the bar itself.
 */
export async function pickTool(page: Page, id: string): Promise<void> {
  const item = page.getByTestId(`tool-${id}`);
  if (!(await item.isVisible())) {
    await page.locator('[data-tool-group]', { has: item }).locator('.tool-group-button').click();
  }
  await item.click();
}

/** Waits until an app file (settings, favourites…) has really been written: it is saved in the background, so a reload straight after a change can beat it. */
export async function waitForAppFile(page: Page, name: string): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        (key) =>
          new Promise<boolean>((resolve) => {
            const open = indexedDB.open('homecad');
            open.onerror = () => resolve(false);
            open.onsuccess = () => {
              const db = open.result;
              const get = db.transaction('kv').objectStore('kv').get(`app:${key}`);
              get.onsuccess = () => (db.close(), resolve(get.result !== undefined));
              get.onerror = () => (db.close(), resolve(false));
            };
          }),
        name,
      ),
    )
    .toBe(true);
}
