import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { open, pick, technician } from './helpers';

// Dane demo i numery dokumentów zależą od dnia.
test.beforeEach(({ page }) => page.clock.setFixedTime('2026-12-28T09:00:00Z'));

test('ekrany klienta i serwisanta spełniają automatyczne kryteria WCAG 2.1 AA', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const check = async (where: string) => {
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect.soft(r.violations.map((v) => `${where}: ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${where}: przewijanie w bok`).toBeLessThanOrEqual(0);
  };
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Usługi serwisu' })).toBeVisible();
  await check('logowanie');
  await open(page, `${technician}#kosztorysy`, false);
  const go = (name: string) => page.getByRole('navigation', { name: 'Widoki' }).getByRole('button', { name }).click();
  await page.getByRole('button', { name: 'Nowy kosztorys' }).click();
  await check('kosztorys');
  await go('Kalendarz'); await expect(page.locator('.day')).toHaveCount(7); await check('plan tygodnia');
  await page.locator('.visit:not(.pickup)').first().click(); await check('wizyta'); await page.getByRole('button', { name: 'Zamknij' }).last().click();
  await page.getByRole('button', { name: 'Miesiąc', exact: true }).click(); await expect(page.locator('.month-day').first()).toBeVisible(); await check('miesiąc serwisu');
  await page.getByRole('button', { name: /^W serwisie/ }).click(); await expect(page.locator('.service-card').first()).toBeVisible(); await check('karty serwisowe');
  await page.getByRole('button', { name: 'Edytuj kartę' }).first().click(); await check('edycja karty');
  await go('Paszport'); await page.getByRole('button', { name: 'Dodaj gwarancję' }).click(); await check('paszport');
  await go('Pieczątki'); await expect(page.locator('.stamps')).toBeVisible(); await check('karta');
  await go('Klienci'); await page.getByRole('button', { name: 'Dodaj rower' }).click(); await check('klienci');
  await page.getByRole('button', { name: 'Edytuj rower' }).first().click(); await check('edycja roweru');
  await go('Serwis'); await expect(page.getByLabel('Nazwa serwisu')).toBeVisible(); await check('ustawienia');
  await go('Pulpit'); await expect(page.locator('.bars-month').first()).toBeVisible(); await check('pulpit');
  await page.getByRole('group', { name: 'Panel' }).getByRole('button', { name: 'Klient' }).click();
  await go('Kalendarz'); await page.locator('.month-grid button:enabled').first().click(); await check('zapis klienta');
});

test('widoki spełniają automatyczne kryteria WCAG 2.1 AA', async ({ page }) => {
  // Animacje chwilowo obniżają krycie, więc kontrast mierzymy bez nich.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, technician);
  const check = async (where: string) => {
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(r.violations.map((v) => `${where}: ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  };
  await check('start');
  await pick(page, 'front_tire', 'Przednia opona');
  for (const tab of ['Przegląd', 'Historia', 'Zdjęcia', 'Dane techniczne']) { await page.getByRole('tab', { name: tab }).click(); await check(tab); }
  await page.getByRole('button', { name: 'Dodaj wpis serwisowy' }).click();
  await check('formularz');
});
