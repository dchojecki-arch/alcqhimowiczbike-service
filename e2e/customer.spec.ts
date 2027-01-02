import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { readFile } from 'node:fs/promises';
import { open, pick, technician } from './helpers';

const view = (p: Page, name: string) => p.getByRole('navigation', { name: 'Widoki' }).getByRole('button', { name }).click();
/** Przełącza konto bez odświeżania strony, bo dane demo żyją w pamięci karty. */
const as = (p: Page, role: 'Klient' | 'Serwisant') => p.getByRole('group', { name: 'Panel' }).getByRole('button', { name: role }).click();

// Dane demo i numery dokumentów zależą od dnia.
test.beforeEach(({ page }) => page.clock.setFixedTime('2026-12-28T09:00:00Z'));

test('przed logowaniem widać marki, usługi i kontakt, a wejście wymaga numeru klienta i hasła', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Autoryzowany dealer' })).toContainText('Cannondale');
  await expect(page.getByRole('region', { name: 'Centrum serwisowe e-bike' })).toContainText('Avinox');
  await expect(page.getByRole('region', { name: 'Usługi serwisu' })).toContainText('Bikefitting');
  await expect(page.getByRole('navigation', { name: 'Widoki' })).toHaveCount(0);
  const send = page.getByRole('button', { name: 'Zaloguj się' });
  await page.getByLabel('Numer klienta').fill('kl 100 001');
  await page.getByLabel('Hasło', { exact: true }).fill('zle-haslo');
  await send.click();
  await expect(page.getByRole('alert')).toHaveText('Numer lub hasło się nie zgadza.');
  await page.getByLabel('Hasło', { exact: true }).fill('demo-klient-2026');
  await send.click();
  await expect(page.getByRole('navigation', { name: 'Widoki' })).toBeVisible();
  await page.getByRole('button', { name: 'Konto' }).click();
  await page.getByRole('button', { name: 'Wyloguj się' }).click();
  await expect(send).toBeVisible();
});

test('kosztorys: serwisant wysyła, klient akceptuje, serwisant kończy, a karta dostaje pieczątkę', async ({ page }) => {
  await open(page, `${technician}#kosztorysy`, false);
  await page.getByRole('button', { name: 'Nowy kosztorys' }).click();
  const form = page.getByRole('form', { name: 'Kosztorys' });
  await form.getByLabel('Diagnoza po oględzinach').fill('Klocki starte, tarcza w normie.');
  await form.getByLabel('Dotyczy części').selectOption('rear_brake_pads');
  await expect(form.getByLabel('Nazwa pozycji')).toHaveValue('Tylne klocki hamulcowe');
  await form.getByLabel('Co i dlaczego trzeba wymienić').fill('Okładzina poniżej 1 mm.');
  await form.getByRole('button', { name: 'Zapisz i wyślij do klienta' }).click();
  await expect(form.getByText('Podaj cenę, na przykład 120,50')).toBeVisible();
  await form.getByLabel('Ilość').fill('2');
  await form.getByLabel('Cena za sztukę (zł)').fill('260,00');
  await expect(form.locator('.total')).toContainText('520,00');
  await form.getByRole('button', { name: 'Zapisz i wyślij do klienta' }).click();
  const card = page.getByRole('article', { name: 'Kosztorys K/2026/0004' });
  await expect(card).toContainText('Czeka na decyzję');
  await expect(card.getByRole('button', { name: 'Akceptuję naprawę' })).toHaveCount(0);

  await as(page, 'Klient');
  await page.getByRole('button', { name: /Powiadomienia, nowe/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Kosztorys czeka na Twoją decyzję/ }).first().click();
  await expect(card).toContainText('Okładzina poniżej 1 mm.');
  await card.getByRole('button', { name: 'Akceptuję naprawę' }).click();
  await page.getByLabel('Uwaga dla serwisu').fill('Proszę o telefon.');
  await page.getByRole('button', { name: /^Akceptuję 520,00/ }).click();
  await expect(card).toContainText('Zaakceptowany');

  await as(page, 'Serwisant');
  await expect(card).toContainText('Proszę o telefon.');
  await card.getByRole('button', { name: 'Zakończ naprawę' }).click();
  await expect(card).toContainText('Naprawa zakończona');
  await view(page, 'Pieczątki');
  await expect(page.locator('.loyalty-score')).toHaveText('4 z 8');
  await expect(page.getByText('Naprawa K/2026/0004')).toBeVisible();
});

test('klient odrzuca kosztorys, a serwisant może go poprawić i wysłać ponownie', async ({ page }) => {
  await open(page, '?rola=klient#kosztorysy', false);
  const card = page.getByRole('article', { name: 'Kosztorys K/2026/0003' });
  await card.getByRole('button', { name: 'Odrzucam' }).click();
  await page.getByRole('button', { name: 'Odrzucam kosztorys' }).click();
  await expect(card).toContainText('Odrzucony');
  await as(page, 'Serwisant');
  await card.getByRole('button', { name: 'Popraw i wyślij ponownie' }).click();
  await card.getByRole('button', { name: 'Edytuj' }).click();
  await page.getByRole('button', { name: 'Usuń pozycję 2' }).click();
  await page.getByRole('button', { name: 'Zapisz i wyślij do klienta' }).click();
  await expect(card).toContainText('Czeka na decyzję');
  await expect(card).toContainText('479,00');
});

test('paszport: klient zamawia za 89 zł, serwis potwierdza wpłatę, klient pobiera PDF', async ({ page }) => {
  await open(page, '?rola=klient#paszport', false);
  await expect(page.locator('.inspections').getByText('Przegląd zerowy')).toBeVisible();
  await expect(page.locator('.inspections')).toContainText('Zbliża się termin');
  await expect(page.locator('.page')).not.toContainText('BK-DEMO');
  const card = page.getByRole('region', { name: 'Cyfrowy paszport roweru' }), pdfButton = card.getByRole('button', { name: 'Pobierz paszport PDF' });
  await expect(pdfButton).toHaveCount(0);
  await card.getByRole('button', { name: 'Zamów za 89 zł' }).click();
  await expect(card).toContainText('Czeka na wpłatę 89 zł');
  await as(page, 'Serwisant');
  await card.getByRole('button', { name: 'Potwierdź wpłatę 89 zł' }).click();
  await page.getByRole('button', { name: 'Tak, wpłata przyjęta' }).click();
  await expect(card).toContainText('Opłacony');
  await as(page, 'Klient');
  const [file] = await Promise.all([page.waitForEvent('download'), pdfButton.click()]);
  expect(file.suggestedFilename()).toBe('paszport-roweru-trail-29.pdf');
  const pdf = await PDFDocument.load(await readFile((await file.path())!));
  expect(pdf.getTitle()).toBe('Cyfrowy paszport roweru: Demo Trail 29');
  expect(pdf.getPageCount()).toBeGreaterThan(1);
});

test('rower w 3D: klient zamawia za 49 zł, serwis potwierdza wpłatę i wgrywa model, klient ogląda go w aplikacji', async ({ page }) => {
  await open(page, '?rola=klient');
  const views = page.getByRole('navigation', { name: 'Widoki' });
  const card = page.getByRole('region', { name: 'Twój rower w 3D' }), offer = page.getByRole('article', { name: 'Stan roweru' }).getByRole('button', { name: 'Twój rower w 3D' });
  if (await offer.isVisible()) { await offer.click(); await expect(card).toBeInViewport(); } else await views.getByRole('button', { name: 'Paszport' }).click();
  await card.getByRole('button', { name: 'Zamów za 49 zł' }).click();
  await expect(card).toContainText('Czeka na wpłatę 49 zł');
  await as(page, 'Serwisant');
  const file = card.locator('input[type=file]');
  await expect(card.getByRole('button', { name: 'Potwierdź wpłatę 49 zł' })).toBeVisible();
  await expect(file).toHaveCount(0);
  await card.getByRole('button', { name: 'Potwierdź wpłatę 49 zł' }).click();
  await page.getByRole('button', { name: 'Tak, wpłata przyjęta' }).click();
  await expect(card).toContainText('Opłacony');
  await file.setInputFiles({ name: 'rower.glb', mimeType: '', buffer: Buffer.from('to nie jest model') });
  await expect(card.getByRole('alert')).toContainText('To nie jest kompletny plik modelu');
  await file.setInputFiles('public/models/bicycles/full-suspension-bike/model.glb');
  await expect(card.getByText('Wgraj nową wersję')).toBeVisible();
  await as(page, 'Klient');
  await expect(file).toHaveCount(0);
  await card.getByRole('button', { name: 'Zobacz rower w 3D' }).click();
  await expect(page.locator('.stage')).toHaveAttribute('data-model', 'ready', { timeout: 45_000 });
  await expect(offer).toHaveCount(0);
  await expect(page.getByText(/pobierz/i)).toHaveCount(0);
});

test('serwisant zapisuje przegląd gwarancyjny i dodaje gwarancję', async ({ page }) => {
  await open(page, `${technician}#paszport`, false);
  await page.getByRole('button', { name: 'Zapisz przegląd' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Wynik przeglądu').fill('Bez uwag, śruby dokręcone.');
  await dialog.getByRole('button', { name: 'Zapisz przegląd' }).click();
  await expect(page.locator('.warranty')).toContainText('Wykonane przeglądy: 3 z 3');
  await page.getByRole('button', { name: 'Dodaj gwarancję' }).click();
  const form = page.getByRole('form', { name: 'Nowa gwarancja' });
  await form.getByLabel('Nazwa', { exact: true }).fill('Gwarancja na widelec');
  await form.getByRole('button', { name: 'Zapisz gwarancję' }).click();
  await expect(form.getByRole('alert')).toBeVisible();
  await form.getByLabel('Do', { exact: true }).fill('2030-01-01');
  await form.getByRole('button', { name: 'Zapisz gwarancję' }).click();
  await expect(page.locator('.warranty')).toHaveCount(2);
});

test('serwisant dodaje nowego klienta z rowerem, a wydane dane pozwalają się zalogować', async ({ page }) => {
  await open(page, `${technician}#klienci`, false);
  await page.getByRole('button', { name: 'Nowy klient' }).click();
  const form = page.getByRole('form', { name: 'Nowy rower' });
  await form.getByLabel('Imię i nazwisko').fill('Ewa Testowa');
  await form.getByLabel('Telefon (niewymagany)').fill('600 100 200');
  await form.getByLabel('Rodzaj roweru').selectOption('ebike');
  await form.getByLabel('Marka').fill('Demo');
  await form.getByLabel('Model').fill('Nowy');
  await form.getByRole('button', { name: 'Dodaj klienta i wydaj hasło' }).click();
  const access = page.getByRole('dialog', { name: 'Dane do logowania' });
  const number = await access.locator('dd').first().innerText();
  const password = await access.getByTestId('password').innerText();
  expect(number).toMatch(/^KL-\d{6}$/);
  await access.getByRole('button', { name: 'Gotowe' }).click();
  await expect(page.getByRole('region', { name: 'Wybrany klient' }).getByRole('link', { name: '+48600100200' })).toBeVisible();
  await page.getByLabel('Tytuł').fill('Rower dodany');
  await page.getByLabel('Treść').fill('Zapraszamy na przegląd zerowy.');
  await expect(page.getByText('Klient zobaczy je w aplikacji pod ikoną dzwonka.')).toBeVisible();
  await page.getByRole('button', { name: 'Wyślij powiadomienie' }).click();
  await expect(page.getByText('Powiadomienie wysłane do klienta.')).toBeVisible();
  await page.getByRole('button', { name: 'Konto' }).click();
  await page.getByRole('button', { name: 'Wyloguj się' }).click();
  await page.getByLabel('Numer klienta').fill(number);
  await page.getByLabel('Hasło', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  await expect(page.locator('#bike')).toContainText('Demo Nowy');
  await expect(page.locator('#bike option')).toHaveCount(1);
  await page.getByRole('button', { name: /Powiadomienia, nowe/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Zapraszamy na przegląd zerowy.');
});

test('serwisant poprawia dane części i dodaje brakującą', async ({ page }) => {
  await open(page, technician);
  await pick(page, 'saddle', 'Siodło');
  await page.getByRole('tab', { name: 'Dane techniczne' }).click();
  await page.getByRole('button', { name: 'Edytuj dane części' }).click();
  await page.getByLabel('Producent').fill('Demo Saddle');
  await page.getByRole('button', { name: 'Zapisz dane' }).click();
  await expect(page.getByRole('tabpanel')).toContainText('Demo Saddle');
  await page.getByRole('button', { name: 'Zamknij panel części' }).click();
  if (!(await page.locator('.parts').isVisible())) await page.getByRole('button', { name: 'Lista części' }).first().click();
  await page.getByRole('button', { name: 'Dodaj część' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Część, której rower jeszcze nie ma').selectOption('bell');
  await dialog.getByLabel('Model').fill('Ding');
  await dialog.getByRole('button', { name: 'Dodaj część' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Dzwonek' })).toBeVisible();
  await expect(page.getByRole('tabpanel')).toContainText('Ding');
});

test('ustawienia serwisu zmieniają ekran przed logowaniem i zasady karty', async ({ page }) => {
  await open(page, `${technician}#serwis`, false);
  await page.getByLabel('Marki, których jesteś dealerem').fill('KTM\nNowa Marka');
  await page.getByLabel('Liczba pieczątek do nagrody').fill('3');
  await page.getByRole('button', { name: 'Zapisz ustawienia' }).click();
  await expect(page.getByText('Ustawienia zapisane.')).toBeVisible();
  await view(page, 'Pieczątki');
  await page.getByRole('button', { name: 'Wydaj nagrodę' }).click();
  await expect(page.locator('.loyalty-score')).toHaveText('0 z 3');
  await page.getByRole('button', { name: 'Konto' }).click();
  await page.getByRole('button', { name: 'Wyloguj się' }).click();
  await expect(page.getByRole('region', { name: 'Autoryzowany dealer' })).toContainText('Nowa Marka');
});

test('klient nie ma narzędzi serwisanta', async ({ page }) => {
  await open(page, '?rola=klient#klienci', false);
  await expect(page.getByRole('navigation', { name: 'Widoki' }).getByRole('button')).toHaveCount(5);
  await expect(page.locator('.explorer')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dodaj część' })).toHaveCount(0);
  await view(page, 'Kosztorysy');
  await expect(page.getByRole('button', { name: 'Nowy kosztorys' })).toHaveCount(0);
});

test('podgląd: wejście jednym kliknięciem w obu rolach', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Wejdź jako właściciel serwisu/ }).click();
  await expect(page.getByRole('navigation', { name: 'Widoki' }).getByRole('button', { name: 'Klienci' })).toBeVisible();
  await page.goto('/');
  await page.getByRole('button', { name: /Wejdź jako klient/ }).click();
  await expect(page.getByRole('navigation', { name: 'Widoki' }).getByRole('button', { name: 'Kosztorysy' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Widoki' }).getByRole('button', { name: 'Klienci' })).toHaveCount(0);
});
