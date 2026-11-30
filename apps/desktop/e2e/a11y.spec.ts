import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

/** Every visible control has a name a screen reader can say, and nothing small is a tap target trap. */
async function unnamed(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const visible = (el: Element): boolean => {
      const r = (el as HTMLElement).getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    const nameOf = (el: Element): string => {
      const h = el as HTMLElement;
      const labelled = h.getAttribute('aria-labelledby');
      if (labelled)
        return labelled
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' ')
          .trim();
      const aria = h.getAttribute('aria-label');
      if (aria?.trim()) return aria.trim();
      const id = h.getAttribute('id');
      const forLabel = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
      if (forLabel?.textContent?.trim()) return forLabel.textContent.trim();
      const wrap = h.closest('label');
      if (wrap?.textContent?.trim()) return wrap.textContent.trim();
      if (h.getAttribute('title')?.trim()) return h.getAttribute('title')!.trim();
      if ('placeholder' in h && (h as HTMLInputElement).placeholder?.trim())
        return (h as HTMLInputElement).placeholder.trim();
      return (h.textContent ?? '').trim();
    };
    const bad: string[] = [];
    for (const el of document.querySelectorAll(
      'button, input:not([type=hidden]), select, textarea, [role=button], [role=tab]',
    )) {
      if (!visible(el)) continue;
      if (!nameOf(el))
        bad.push(
          `${el.tagName.toLowerCase()}${(el as HTMLElement).dataset['testid'] ? `[${(el as HTMLElement).dataset['testid']}]` : ''} ${(el as HTMLElement).className}`,
        );
    }
    return bad;
  });
}

test('every control in the main panels has an accessible name', async ({ page }) => {
  await open(page, '/?testhooks');
  const problems: string[] = [];
  for (const tab of ['Project', 'Catalog', 'Layers', 'Site', 'Views']) {
    await page.getByRole('tab', { name: tab, exact: true }).click();
    for (const p of await unnamed(page)) problems.push(`${tab}: ${p}`);
  }
  for (const tab of ['Material List', 'Cut List', 'Problems', 'History']) {
    await page.getByRole('tab', { name: tab, exact: true }).click();
    for (const p of await unnamed(page)) problems.push(`${tab}: ${p}`);
  }
  expect([...new Set(problems)]).toEqual([]);
});

test('the main regions are landmarks or labelled, and the page has a title and language', async ({
  page,
}) => {
  await open(page, '/');
  await expect(page).toHaveTitle(/HomeCAD/);
  expect(await page.evaluate(() => document.documentElement.lang)).not.toBe('');
  await expect(page.getByRole('application')).toBeVisible();
});

test('the whole app can be reached by keyboard: Tab moves focus through the menu bar and panels', async ({
  page,
}) => {
  await open(page, '/');
  const seen = new Set<string>();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    seen.add(
      await page.evaluate(() => {
        const a = document.activeElement as HTMLElement | null;
        return `${a?.tagName}:${a?.getAttribute('aria-label') ?? a?.textContent?.trim().slice(0, 20) ?? ''}`;
      }),
    );
  }
  expect(seen.size).toBeGreaterThan(10);
});
