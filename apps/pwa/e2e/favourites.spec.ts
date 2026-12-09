import { expect, test } from '@playwright/test';
import { addCoffee, loadCatalog, openFromLibrary } from './helpers';

test('favourites without a rating: from the library or by hand, ♥ filter, on the shortlist', async ({ page }) => {
  await loadCatalog(page);

  // from the library
  await openFromLibrary(page, 'vits ethiopia bonga', 'Äthiopien Bonga Forest');
  await page.getByTestId('favourite-toggle').click();
  await expect(page.getByText('Added to your favourites')).toBeVisible();
  await expect(page.getByTestId('favourite-toggle')).toHaveAttribute('aria-pressed', 'true');

  // by hand
  await page.goto('./#/products/new?favourite=1');
  await expect(page.getByTestId('product-favourite')).toBeChecked();
  await page.getByLabel('Brand').fill('Kaffeerösterei am Eck');
  await page.getByLabel('Name').fill('Hausmischung');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Hausmischung' })).toBeVisible();
  await page.getByTestId('favourite-toggle').click();
  await expect(page.getByText('Removed from your favourites')).toBeVisible();
  await expect(page.getByTestId('favourite-toggle')).toHaveAttribute('aria-pressed', 'false');

  await page.goto('./#/library');
  await page.getByTestId('library-search').fill('');
  await page.getByRole('radio', { name: '♥' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(1);
  await expect(page.getByTestId('library-item')).toContainText('Äthiopien Bonga Forest');

  // an unrated favourite is one to buy; rating it later reuses its product
  await page.goto('./#/');
  await expect(page.getByTestId('my-coffee')).toHaveCount(1);
  await page.getByTestId('my-coffee').click();
  await page.locator('[data-star="2"]').click();
  await page.getByTestId('rating-save').click();
  await expect(page.getByText('Rating saved')).toBeVisible();
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page.getByTestId('avoid')).toBeVisible();
  await expect(page.getByTestId('my-coffee')).toHaveCount(1);
});

test('an own coffee opens on its page', async ({ page }) => {
  await addCoffee(page);
  await expect(page.getByText("You added this coffee yourself")).toBeVisible();
});
