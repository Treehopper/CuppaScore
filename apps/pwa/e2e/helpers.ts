import { expect, type Page } from '@playwright/test';

/** Adds a coffee that isn't in the library (optionally rated right away) and leaves the page on it. */
export async function addCoffee(page: Page, o: { roaster?: string; name?: string; stars?: number } = {}): Promise<void> {
  const name = o.name ?? 'Hausmischung';
  await page.goto('./#/products/new');
  await page.getByLabel('Brand').fill(o.roaster ?? 'Kaffeerösterei am Eck');
  await page.getByLabel('Name').fill(name);
  if (o.stars) await page.locator(`[data-star="${o.stars}"]`).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

/** Searches the library and opens the first coffee once the results show `expectText`. */
export async function openFromLibrary(page: Page, q: string, expectText: string): Promise<void> {
  await page.goto('./#/library');
  await page.getByTestId('library-search').fill(q);
  const first = page.getByTestId('library-item').first();
  await expect(first).toContainText(expectText);
  await first.click();
  await expect(page.getByRole('heading', { level: 1, name: expectText })).toBeVisible();
}

/** Loads the Munich catalog through Settings → Catalog (F4). */
export async function loadCatalog(page: Page): Promise<void> {
  await page.goto('./#/settings');
  await page.getByRole('button', { name: 'Reload Munich catalog' }).click();
  await expect(page.getByTestId('catalog-info')).toContainText(/Munich: \d{3} coffees/);
}
