import { expect, test } from '@playwright/test';
import { open, technician } from './helpers';

test.beforeEach(({ page }) => page.clock.setFixedTime('2026-12-28T09:00:00Z'));

test('serwis widzi miesiąc i rok, a klient nie ma tej zakładki', async ({ page }) => {
  await open(page, `${technician}#pulpit`, false);
  const month = page.getByRole('region', { name: 'Miesiąc', exact: true }), year = page.getByRole('region', { name: 'Rok', exact: true });
  await expect(month).toContainText('grudzień 2026');
  await expect(year.locator('.stat', { hasText: 'Nowe rowery' }).locator('strong')).toHaveText('8');
  await month.getByRole('button', { name: 'Poprzedni miesiąc' }).click();
  await expect(month).toContainText('listopad 2026');
  await year.getByRole('button', { name: /^marzec 2026: zarejestrowane/ }).click();
  await expect(month).toContainText('marzec 2026');
  await expect(month.locator('.stat', { hasText: 'Nowe konta klientów' }).locator('strong')).toHaveText('1');
  await expect(month.locator('.stat', { hasText: 'Wejścia klientów' })).toContainText('Liczymy od 03.08.2026');
  await year.getByText('Pokaż liczby w tabeli').click();
  await expect(year.getByRole('row')).toHaveCount(11);
  await page.getByRole('group', { name: 'Panel' }).getByRole('button', { name: 'Klient' }).click();
  await expect(page.getByRole('navigation', { name: 'Widoki' }).getByRole('button', { name: 'Kalendarz' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pulpit' })).toHaveCount(0);
});

test('wejście klienta zwiększa licznik', async ({ page }) => {
  await open(page, `${technician}#pulpit`, false);
  const visits = page.getByRole('region', { name: 'Stan na dziś' }).locator('.stat', { hasText: 'Wejścia klientów' }).locator('strong');
  const before = Number(await visits.textContent());
  const as = (role: string) => page.getByRole('group', { name: 'Panel' }).getByRole('button', { name: role }).click();
  await as('Klient');
  await expect(page.getByRole('navigation', { name: 'Widoki' }).getByRole('button', { name: 'Klienci' })).toHaveCount(0);
  await as('Serwisant');
  await page.getByRole('navigation', { name: 'Widoki' }).getByRole('button', { name: 'Pulpit' }).click();
  await expect(visits).toHaveText(String(before + 1));
});
