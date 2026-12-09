import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('welcome flow: theme preview, region catalog, favourites, gear; shown only once', async ({ page }) => {
  await page.goto('./');
  await expect(page).toHaveURL(/#\/welcome$/);
  await expect(page.getByRole('heading', { name: 'Welcome to CupLog' })).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByText('Step 1 of 5')).toBeVisible();

  await page.getByRole('radio', { name: 'Solarized Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'solarized-dark');
  await page.getByRole('button', { name: 'Next' }).click();

  // install card (Android Chrome without a deferred prompt → menu hint)
  await expect(page.getByRole('heading', { name: 'Put CupLog on your home screen' })).toBeVisible();
  await expect(page.getByText('Use your browser\'s menu')).toBeVisible();
  await page.getByRole('button', { name: 'Not now' }).click();

  // region: Munich is preselected and loads the catalog in the background (F4)
  await expect(page.getByRole('heading', { name: 'Where do you buy coffee?' })).toBeVisible();
  await expect(page.getByRole('radio', { name: /Munich/ })).toBeChecked();
  await page.getByRole('button', { name: 'Next' }).click();

  // favourites from the catalog, without a bag (they shape recommendations)
  await expect(page.getByRole('heading', { name: 'Coffees you already love?' })).toBeVisible();
  const search = page.getByLabel('Find in catalog');
  for (const q of ['vits ethiopia bonga', 'dallmayr']) {
    await search.fill(q);
    await page.getByTestId('catalog-result').first().click();
  }
  const favs = page.getByTestId('welcome-favourites');
  await expect(favs.getByRole('listitem')).toHaveCount(2);
  await expect(favs).toContainText('Vits der Kaffee – Äthiopien Bonga Forest');
  await favs.getByRole('button', { name: /^Remove / }).last().click();
  await expect(favs.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(page.getByRole('heading', { name: 'Your brewing gear' })).toBeVisible();
  await page.getByLabel('V60').check();
  await page.getByRole('button', { name: 'Start rating' }).click();

  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('navigation')).toBeVisible();
  // the favourite is on the shortlist right away
  await expect(page.getByTestId('my-coffee')).toHaveCount(1);
  await expect(page.getByTestId('my-coffee')).toContainText('Äthiopien Bonga Forest');

  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByTestId('catalog-info')).toContainText(/Munich: \d{3} coffees/);
  await expect(page.getByLabel('V60')).toBeChecked();
  await expect(page.getByLabel('Espresso machine')).not.toBeChecked();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export all (JSON)' }).click()]);
  const bundle = JSON.parse(await readFile(await dl.path(), 'utf8'));
  expect(bundle.settings.onboardingCompletedAt).toBeTruthy();
  expect(bundle.settings.ownedMethods).toEqual(['v60']);

  await page.goto('./');
  await expect(page.getByRole('navigation')).toBeVisible();
  await expect(page).not.toHaveURL(/welcome/);
});

test('skip finishes the flow; deep links never show it', async ({ page }) => {
  await page.goto('./#/library');
  await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible();
  await page.goto('./');
  await expect(page).toHaveURL(/#\/welcome$/);
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page).toHaveURL(/#\/$/);
  await page.goto('./');
  await expect(page.getByRole('navigation')).toBeVisible();
  await expect(page).not.toHaveURL(/welcome/);
});

test.describe('on iPhone', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  test('shows the Add to Home Screen steps', async ({ page }) => {
    await page.goto('./#/welcome');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Tap Share in Safari')).toBeVisible();
    await expect(page.getByText('Add to Home Screen')).toBeVisible();
    await expect(page.getByText('Open as Web App')).toBeVisible();
  });
});
