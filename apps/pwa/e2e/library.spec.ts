import { expect, test } from '@playwright/test';
import { addCoffee, loadCatalog } from './helpers';

test('rate a library coffee: stars, note; re-rate; remove + undo; shows in list and on Home', async ({ page }) => {
  await loadCatalog(page);
  await page.goto('./');
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My coffees' })).toBeVisible();
  await expect(page.getByTestId('home-empty')).toBeVisible();
  await page.getByRole('link', { name: 'Find coffees to rate' }).click();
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
  await form.getByRole('button', { name: 'Add a note' }).click();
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

  // back to the library, listed as rated with stars
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible();
  await page.getByRole('radio', { name: 'Rated' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(1);
  await expect(page.getByTestId('library-item')).toContainText('5');

  // on Home under "Buy again", grouped by brand
  await page.getByRole('navigation').getByRole('link', { name: 'My coffees' }).click();
  await expect(page.getByTestId('buy')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Vits der Kaffee' }).getByTestId('my-coffee')).toContainText('Äthiopien Bonga Forest');

  // remove + undo; back from a coffee opened on Home goes Home
  await page.getByTestId('my-coffee').click();
  await page.getByRole('button', { name: 'Remove rating' }).click();
  await expect(page.getByText('Rating removed')).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Your rating' })).not.toHaveAttribute('aria-valuenow');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('slider', { name: 'Your rating' })).toHaveAttribute('aria-valuenow', '5');
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My coffees' })).toBeVisible();
});

test('Home: buy / avoid / okay by brand, search filters them', async ({ page }) => {
  await addCoffee(page, { roaster: 'Dallmayr', name: 'Prodomo', stars: 5 });
  await addCoffee(page, { roaster: 'Dallmayr', name: 'Crema d’Oro', stars: 4 });
  await addCoffee(page, { roaster: 'Dallmayr', name: 'Ethiopia', stars: 1 });
  await addCoffee(page, { roaster: 'Tchibo', name: 'Feine Milde', stars: 2 });
  await addCoffee(page, { roaster: 'Lavazza', name: 'Qualità Rossa', stars: 3 });
  await page.goto('./#/');

  const buy = page.getByTestId('buy');
  const avoid = page.getByTestId('avoid');
  await expect(buy).toBeVisible();
  await expect(avoid).toBeVisible();
  // a brand you like can still have a coffee to avoid
  const dallmayr = page.getByRole('region', { name: 'Dallmayr' });
  await expect(dallmayr).toHaveCount(2);
  await expect(dallmayr.first().getByTestId('my-coffee')).toHaveText([/Prodomo/, /Crema d’Oro/]);
  await expect(page.getByRole('region', { name: 'Tchibo' })).toBeVisible();
  // "okay" is folded away
  await expect(page.getByRole('region', { name: 'Lavazza' })).toBeHidden();
  await page.getByText('Okay (1)').click();
  await expect(page.getByRole('region', { name: 'Lavazza' })).toBeVisible();

  await page.getByTestId('home-search').fill('tchibo');
  await expect(page.getByTestId('my-coffee')).toHaveCount(1);
  await expect(buy).toBeHidden();
  await page.getByTestId('home-search').fill('nothing like this');
  await expect(page.getByTestId('home-empty')).toContainText('None of your rated coffees matches.');
});

test('add a coffee that is not in the library, named from the search, rated in one go', async ({ page }) => {
  await loadCatalog(page);
  await page.goto('./#/library');
  await page.getByTestId('library-search').fill('Hausmischung Eck');
  await expect(page.getByTestId('library-empty')).toBeVisible();
  await page.getByTestId('add-missing').click();
  await expect(page.getByRole('heading', { name: 'Add coffee' })).toBeVisible();
  await expect(page.getByLabel('Name')).toHaveValue('Hausmischung Eck');
  await page.getByLabel('Brand').fill('Kaffeerösterei am Eck');
  await page.locator('[data-star="4"]').click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hausmischung Eck' })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Your rating' })).toHaveAttribute('aria-valuenow', '4');

  await page.goto('./#/library');
  await expect(page.getByTestId('library-item')).toHaveCount(1);
  await expect(page.getByTestId('library-item')).toContainText('Added by you');
  await page.getByTestId('library-search').fill('');
  await page.getByRole('radio', { name: 'Rated' }).click();
  await expect(page.getByTestId('library-item')).toHaveCount(1);
});
