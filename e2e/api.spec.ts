import { expect, test } from '@playwright/test';
import { open, pick } from './helpers';

test('pełna ścieżka przez serwer i Postgres: serwisant zapisuje, klient widzi', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Zaloguj się')).toBeVisible();
  await page.getByRole('button', { name: 'Marek Zieliński' }).click();
  await page.locator('#bike').selectOption('bic_mtb');
  await pick(page, 'rear_tire', 'Tylna opona');
  await page.getByRole('button', { name: 'Dodaj wpis serwisowy' }).click();
  await page.locator('.diagnosis label', { hasText: 'Do obserwacji' }).click();
  await page.getByLabel('Opis czynności').fill('Drobne nacięcie bieżnika');
  await page.locator('#entry-photos').setInputFiles('public/demo/photos/front_tire-before.webp');
  await expect(page.locator('.pending li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Sprawdź wpis' }).click();
  await page.locator('#approve-entry').check();
  await page.getByRole('button', { name: 'Zapisz wpis' }).click();
  await expect(page.locator('.panel-head')).toContainText('Wymaga kontroli');

  await page.getByRole('button', { name: 'Anna Nowak' }).click();
  await open(page, '?rower=bic_mtb');
  await pick(page, 'rear_tire', 'Tylna opona');
  await expect(page.locator('.panel-head')).toContainText('Wymaga kontroli');
  await page.getByRole('tab', { name: 'Zdjęcia' }).click();
  const img = page.locator('.photo-grid img').first();
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
  const denied = await page.request.get('/api/bicycles/bic_road/components');
  expect(denied.status()).toBe(404);
});
