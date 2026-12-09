import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addCoffee, loadCatalog } from './helpers';

const THEMES = ['crema', 'espresso', 'solarized-light', 'solarized-dark'] as const;
const ROUTES = ['#/', '#/library', '#/products/new', '#/settings', '#/welcome', '#/discover'];

async function seed(page: Page): Promise<void> {
  await loadCatalog(page);
  await addCoffee(page, { stars: 4 });
  await addCoffee(page, { roaster: 'Tchibo', name: 'Feine Milde', stars: 2 });
  await addCoffee(page, { roaster: 'Tchibo', name: 'Barista', stars: 3 });
}

// the service worker's precache download only slows these scans down
test.use({ serviceWorkers: 'block' });

async function scan(page: Page, where: string): Promise<void> {
  // every screen renders a page heading once its first query has resolved
  await expect(page.locator('main h1')).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const summary = violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(summary, `axe violations on ${where}`).toEqual([]);
}

for (const theme of THEMES) {
  test(`axe: no WCAG A/AA violations in ${theme}`, async ({ page }) => {
    test.setTimeout(120_000); // ~25 axe scans
    await page.addInitScript((th) => {
      localStorage.setItem('cuplog:prefs', JSON.stringify({ theme: th }));
    }, theme);
    await seed(page);
    for (const route of ROUTES) {
      await page.goto(`./${route}`);
      await scan(page, `${route} (${theme})`);
    }
    // every welcome card
    await page.goto('./#/welcome');
    for (const [i, name] of ['Next', 'Not now', 'Next', 'Next'].entries()) {
      await page.getByRole('button', { name }).click();
      await scan(page, `welcome card ${i + 2} (${theme})`);
    }
    // detail screens and expanded forms
    await page.goto('./#/');
    await page.getByText(/^Okay/).click();
    await scan(page, `home with okay coffees open (${theme})`);
    await page.goto('./#/library');
    await page.getByTestId('library-item').first().click();
    await page.getByRole('button', { name: 'Add a note' }).click();
    await scan(page, `catalog coffee with rating form (${theme})`);
    await page.goto('./#/library');
    await page.getByRole('radio', { name: 'Rated' }).click();
    await page.getByTestId('library-item').first().click();
    await scan(page, `rated own coffee (${theme})`);
  });
}
