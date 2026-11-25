import { expect, test } from '@playwright/test';
import { addCoffee, loadCatalog, openFromLibrary } from './helpers';

test('favourites without a bag: from the library or by hand, ♥ filter, reused by Add bag', async ({ page }) => {
  await loadCatalog(page);

  // from the library
  await openFromLibrary(page, 'vits ethiopia bonga', 'Äthiopien Bonga Forest');
  await page.getByTestId('favourite-toggle').click();
  await expect(page.getByText('Added to your favourites')).toBeVisible();
  await expect(page.getByTestId('favourite-toggle')).toHaveAttribute('aria-pressed', 'true');

  // by hand
  await page.goto('./#/products/new?favourite=1');
  await expect(page.getByTestId('product-favourite')).toBeChecked();
  await page.getByLabel('Roaster').fill('Kaffeerösterei am Eck');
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

  // buying a bag of a favourite later reuses its product
  await page.goto('./#/bags/new');
  await page.getByLabel('Find in catalog').fill('vits ethiopia bonga');
  await page.getByTestId('catalog-result').first().click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: /Äthiopien Bonga Forest · / })).toBeVisible();
  await page.goto('./#/library');
  await expect(page.getByTestId('library-item')).toHaveCount(1);
  await page.getByTestId('library-item').click();
  await expect(page.getByTestId('bag-card')).toHaveCount(1);
});

test('an own coffee opens on its page', async ({ page }) => {
  await addCoffee(page);
  await expect(page.getByText("You added this coffee yourself")).toBeVisible();
});
