import { expect, test } from '@playwright/test';
import { loadCatalog } from './helpers';

test('rate a library coffee: stars, flavours, note; re-rate; remove + undo; shows in list, stats and bags', async ({ page }) => {
  await loadCatalog(page);
  await page.goto('./');
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible();
  await expect(page.getByText(/^\d{3} coffees$/)).toBeVisible();

  await page.getByTestId('library-search').fill('vits ethiopia bonga');
  const item = page.getByTestId('library-item').first();
  await expect(item).toContainText('Äthiopien Bonga Forest');
  await expect(item).toContainText('Rate');
  await item.click();

  const form = page.getByTestId('coffee-rating');
  await expect(page.getByTestId('rating-save')).toBeDisabled();
  // left part of the 4th star = 3.5
  const star = page.locator('[data-star="4"]');
  const box = (await star.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height / 2);
  await expect(page.getByRole('slider', { name: 'Your rating' })).toHaveAttribute('aria-valuenow', '3.5');
  await form.getByRole('button', { name: 'Add flavours and a note' }).click();
  await form.getByRole('button', { name: 'Berry' }).click();
  await form.getByLabel('Note').fill('Juicy as a V60');
  await page.getByTestId('rating-save').click();
  await expect(page.getByText('Rating saved')).toBeVisible();
  await expect(form).toContainText(/Rated /);
  await expect(page.getByTestId('rating-save')).toBeDisabled();

  // reload keeps it; re-rate
  await page.reload();
  await expect(page.getByRole('slider', { name: 'Your rating' })).toHaveAttribute('aria-valuenow', '3.5');
  await expect(form.getByLabel('Note')).toHaveValue('Juicy as a V60');
  await page.locator('[data-star="5"]').click();
  await page.getByRole('button', { name: 'Update rating' }).click();
  await expect(page.getByText('Rating updated')).toBeVisible();

  // listed as rated, with stars
  await page.getByRole('link', { name: 'Back' }).click();
  await page.getByRole('radio', { name: 'Rated' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(1);
  await expect(page.getByTestId('library-item')).toContainText('5');

  await page.getByRole('link', { name: 'Stats' }).click();
  await expect(page.getByTestId('insights')).toBeVisible();
  await expect(page.getByTestId('top-row')).toContainText('Äthiopien Bonga Forest');

  // remove + undo
  await page.getByTestId('top-row').click();
  await page.getByRole('button', { name: 'Remove rating' }).click();
  await expect(page.getByText('Rating removed')).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Your rating' })).not.toHaveAttribute('aria-valuenow');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('slider', { name: 'Your rating' })).toHaveAttribute('aria-valuenow', '5');

  // a bag of it from the coffee page
  await page.getByRole('link', { name: 'Add bag' }).click();
  await expect(page.getByTestId('catalog-picked').or(page.getByTestId('bag-product'))).toBeVisible();
  await page.getByLabel('Label').fill('Bag #1');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Äthiopien Bonga Forest · Bag #1' })).toBeVisible();
});

test('add a coffee that is not in the library, named from the search, rated in one go', async ({ page }) => {
  await loadCatalog(page);
  await page.goto('./#/library');
  await page.getByTestId('library-search').fill('Hausmischung Eck');
  await expect(page.getByTestId('library-empty')).toBeVisible();
  await page.getByTestId('add-missing').click();
  await expect(page.getByRole('heading', { name: 'Add coffee' })).toBeVisible();
  await expect(page.getByLabel('Name')).toHaveValue('Hausmischung Eck');
  await page.getByLabel('Roaster').fill('Kaffeerösterei am Eck');
  await page.locator('[data-star="4"]').click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hausmischung Eck' })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Your rating' })).toHaveAttribute('aria-valuenow', '4');

  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(1);
  await expect(page.getByTestId('library-item')).toContainText('Added by you');
  await page.getByTestId('library-search').fill('');
  await page.getByRole('radio', { name: 'Rated' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(1);
});
