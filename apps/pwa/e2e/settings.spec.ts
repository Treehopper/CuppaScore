import { expect, test } from '@playwright/test';

test('domain settings are stored in the backend and survive reload', async ({ page }) => {
  await page.goto('./#/settings');
  const aero = page.getByRole('checkbox', { name: 'AeroPress' });
  // no brewing gear is assumed until you pick it
  await expect(aero).not.toBeChecked();
  await aero.check();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'AeroPress' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Flair NEO' })).not.toBeChecked();
});
