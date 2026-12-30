import { expect, test, type Page } from '@playwright/test';
import { open, technician } from './helpers';

const view = (p: Page, name: string) => p.getByRole('navigation', { name: 'Widoki' }).getByRole('button', { name }).click();
const as = (p: Page, role: 'Klient' | 'Serwisant') => p.getByRole('group', { name: 'Panel' }).getByRole('button', { name: role }).click();
// Stały dzień: poniedziałek. Kolejne dni przyjęć to 29, 30 i 31 grudnia, a 1 stycznia jest świętem.
test.beforeEach(({ page }) => page.clock.setFixedTime('2026-12-28T09:00:00Z'));

test('klient prosi o termin, serwis potwierdza, przyjmuje rower i wydaje go po naprawie', async ({ page }) => {
  await open(page, '?rola=klient#kalendarz', false);
  const form = page.getByRole('form', { name: 'Zapis na serwis' });
  await form.getByRole('button', { name: 'Poproś o termin' }).click();
  await expect(form.getByText('Wybierz dzień', { exact: true })).toBeVisible();
  await form.getByLabel('Usługa').selectOption('Mały serwis');
  await expect(form.getByRole('button', { name: /^poniedziałek, 28 grudnia/ })).toBeDisabled();
  await form.getByRole('button', { name: /^wtorek, 29 grudnia/ }).click();
  await form.getByRole('button', { name: '10:00', exact: true }).click();
  await form.getByLabel(/Co się dzieje z rowerem/).fill('Skrzypi suport.');
  await form.getByRole('button', { name: 'Poproś o termin' }).click();
  await expect(page.getByRole('region', { name: 'Umówione wizyty' })).toContainText('Czeka na potwierdzenie');
  await expect(form).toHaveCount(0);

  await as(page, 'Serwisant');
  const request = page.getByRole('region', { name: 'Prośby o termin' }).getByRole('listitem').filter({ hasText: 'Skrzypi suport.' });
  await request.getByRole('button', { name: 'Potwierdź' }).click();
  await expect(request).toHaveCount(0);
  await page.locator('.visit', { hasText: 'Demo Trail 29' }).click();
  const dialog = page.getByRole('dialog', { name: 'Wizyta' });
  await expect(dialog).toContainText('Potwierdzona');
  await dialog.getByRole('button', { name: 'Przyjmij rower' }).click();
  const receive = page.getByRole('form', { name: 'Karta serwisowa' });
  await expect(receive.getByLabel('Co zgłasza klient')).toHaveValue('Mały serwis. Skrzypi suport.');
  await expect(receive.getByLabel('Zadanie 1. Zgłoszenie klienta')).toHaveValue(/Łańcuch/);
  await receive.getByLabel('Krótka notatka dla serwisanta').fill('Klient nie zgadza się na wymianę kasety.');
  while (await receive.getByRole('button', { name: 'Usuń zadanie 2' }).count()) await receive.getByRole('button', { name: 'Usuń zadanie 2' }).click();
  await receive.getByLabel('Nowe zadanie').fill('Wyczyścić suport');
  await receive.getByLabel('Nowe zadanie').press('Enter');
  await receive.getByRole('button', { name: 'Przyjmij i utwórz kartę' }).click();
  const card = page.getByRole('article', { name: 'Karta S/2026/0004' });
  await expect(card).toContainText('Przyjęty');
  await expect(card).toContainText('Klient nie zgadza się na wymianę kasety.');
  await card.getByLabel('Wyczyścić suport').check();
  await expect(card).toContainText('1 z 2');
  await expect(card).toContainText('W naprawie');
  await card.getByRole('button', { name: 'Gotowy do odbioru' }).click();
  await expect(card).toContainText('Niezrobione zadania: 1.');
  await card.getByRole('button', { name: 'Oznacz jako gotowy' }).click();
  await expect(card.getByRole('button', { name: 'Oznacz jako gotowy' })).toHaveCount(0);

  await as(page, 'Klient');
  await expect(page.getByRole('region', { name: 'Rowery w serwisie' })).toContainText('Gotowy do odbioru');
  await expect(page.locator('.page')).not.toContainText('kasety');
  await as(page, 'Serwisant');
  await page.getByRole('button', { name: /^W serwisie/ }).click();
  await card.getByRole('button', { name: 'Wydaj rower' }).click();
  await card.getByRole('button', { name: 'Wydaj mimo to' }).click();
  await expect(page.getByText('Rower wydany.')).toBeVisible();
  await page.getByText('Wydane w ostatnich 30 dniach').click();
  await expect(card).toContainText('Wydany');
});

test('serwisant zapisuje klienta z planu tygodnia, zmienia termin i odwołuje wizytę', async ({ page }) => {
  await open(page, `${technician}#kalendarz`, false);
  await expect(page.getByRole('listitem', { name: 'piątek, 1 stycznia', exact: true })).toContainText('Nowy Rok');
  await page.getByRole('button', { name: 'Zapisz klienta, czwartek, 31 grudnia' }).click();
  const form = page.getByRole('dialog', { name: 'Zapis na serwis' });
  await expect(form.getByLabel('Dzień')).toHaveValue('2026-12-31');
  await expect(form).toContainText('Zapisane rowery: 0 z 6.');
  await form.getByRole('button', { name: 'Klient z bazy' }).click();
  await form.getByLabel('Szukaj klienta lub roweru').fill('trail');
  await form.getByLabel('Rower', { exact: true }).selectOption('bic_mtb');
  await form.getByLabel('Usługa').selectOption('Bikefitting');
  await form.getByLabel('Godzina').fill('12:00');
  await form.getByRole('button', { name: 'Zapisz klienta' }).click();
  const thursday = page.getByRole('listitem', { name: 'czwartek, 31 grudnia', exact: true });
  await thursday.getByRole('button', { name: /Bikefitting/ }).click();
  await page.getByRole('button', { name: 'Zmień termin' }).click();
  const move = page.getByRole('dialog', { name: 'Zmiana terminu' });
  await move.getByLabel('Dzień').fill('2027-01-05');
  await move.getByRole('button', { name: 'Zapisz termin' }).click();
  const tuesday = page.getByRole('listitem', { name: 'wtorek, 5 stycznia', exact: true });
  await tuesday.getByRole('button', { name: /Bikefitting/ }).click();
  await page.getByRole('button', { name: 'Odwołaj' }).click();
  await page.getByLabel('Powód (niewymagany)').fill('Choroba serwisanta');
  await page.getByRole('button', { name: 'Odwołaj wizytę' }).click();
  await expect(tuesday.getByRole('button', { name: /Bikefitting/ })).toHaveCount(0);
  await as(page, 'Klient');
  await page.getByRole('button', { name: /Powiadomienia, nowe/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Choroba serwisanta');
});

test('szybki zapis przez telefon bez konta, a przy przyjęciu nowy klient', async ({ page }) => {
  await open(page, `${technician}#kalendarz`, false);
  await page.getByRole('button', { name: 'Zapisz klienta, czwartek, 31 grudnia' }).click();
  const form = page.getByRole('dialog', { name: 'Zapis na serwis' });
  await form.getByRole('button', { name: 'Zapisz wizytę' }).click();
  await expect(form.getByText('Podaj imię lub nazwisko')).toBeVisible();
  await form.getByLabel('Imię lub nazwisko').fill('Pani Zofia');
  await form.getByLabel(/^Telefon/).fill('601 202 303');
  await form.getByLabel(/^Rower/).fill('Giant, niebieski');
  await form.getByLabel('Usługa').selectOption('Mały serwis');
  await form.getByLabel('Godzina').fill('12:00');
  await form.getByRole('button', { name: 'Zapisz wizytę' }).click();
  await expect(page.getByText('Wizyta zapisana w kalendarzu.')).toBeVisible();
  const thursday = page.getByRole('listitem', { name: 'czwartek, 31 grudnia', exact: true });
  await thursday.getByRole('button', { name: /Pani Zofia/ }).click();
  const visit = page.getByRole('dialog', { name: 'Wizyta' });
  await expect(visit.getByRole('link', { name: '+48601202303' })).toBeVisible();
  await expect(visit).toContainText('bez konta');
  await expect(visit.getByRole('button', { name: 'Klient', exact: true })).toHaveCount(0);
  await visit.getByRole('button', { name: 'Zmień termin' }).click();
  const move = page.getByRole('dialog', { name: 'Zmiana terminu' });
  await expect(move.getByLabel('Imię lub nazwisko')).toHaveValue('Pani Zofia');
  await move.getByLabel('Godzina').fill('13:00');
  await move.getByRole('button', { name: 'Zapisz termin' }).click();
  await thursday.getByRole('button', { name: /13:00.*Pani Zofia/ }).click();
  await visit.getByRole('button', { name: 'Przyjmij rower' }).click();
  await page.getByRole('button', { name: 'Dodaj klienta i rower' }).click();
  const bike = page.getByRole('form', { name: 'Nowy rower' });
  await expect(bike.getByLabel('Imię i nazwisko')).toHaveValue('Pani Zofia');
  await bike.getByLabel('Marka').fill('Giant');
  await bike.getByLabel('Model', { exact: true }).fill('Escape');
  await bike.getByRole('button', { name: 'Dodaj klienta i wydaj hasło' }).click();
  await page.getByRole('dialog', { name: 'Dane do logowania' }).getByRole('button', { name: 'Gotowe' }).click();
  await page.getByRole('form', { name: 'Karta serwisowa' }).getByRole('button', { name: 'Przyjmij i utwórz kartę' }).click();
  await expect(page.getByRole('article', { name: 'Karta S/2026/0004' })).toContainText('Giant Escape');
});

test('klienci: wyszukiwanie, edycja danych i roweru, skróty do pracy', async ({ page }) => {
  await open(page, `${technician}#klienci`, false);
  await page.getByLabel('Szukaj').fill('KOWALCZYK');
  const list = page.locator('.customers');
  await expect(list.getByRole('button')).toHaveCount(1);
  await list.getByRole('button', { name: /Piotr Kowalczyk/ }).click();
  const details = page.getByRole('region', { name: 'Wybrany klient' });
  await expect(details.getByRole('heading', { name: 'Piotr Kowalczyk' })).toBeInViewport();
  await details.getByRole('button', { name: 'Edytuj dane' }).click();
  await details.getByLabel('Telefon').fill('12');
  await details.getByRole('button', { name: 'Zapisz dane' }).click();
  await expect(details.getByText('Podaj numer, na przykład 600 100 200')).toBeVisible();
  await details.getByLabel('Telefon').fill('600 700 800');
  await details.getByRole('button', { name: 'Zapisz dane' }).click();
  await expect(details.getByRole('link', { name: '+48600700800' })).toBeVisible();
  await page.getByLabel('Szukaj').fill('600700');
  await expect(list.getByRole('button')).toHaveCount(1);

  const road = details.getByRole('listitem', { name: 'Demo Road Disc' });
  await road.getByRole('button', { name: 'Edytuj rower' }).click();
  const form = details.getByRole('form', { name: 'Dane roweru' });
  await expect(form.getByLabel('Rodzaj roweru')).toBeDisabled();
  await form.getByLabel('Przebieg (km)').fill('1');
  await form.getByRole('button', { name: 'Zapisz rower' }).click();
  await expect(form).toContainText('Wpis w historii ma już przebieg');
  await form.getByLabel('Przebieg (km)').fill('9999');
  await form.getByLabel('Model').fill('Revelator');
  await form.getByRole('button', { name: 'Zapisz rower' }).click();
  await expect(details.getByRole('listitem', { name: 'Demo Revelator' })).toContainText('9999 km');

  await details.getByRole('listitem', { name: 'Demo E-Trail' }).getByRole('button', { name: 'Karta serwisowa' }).click();
  await expect(page.getByRole('article', { name: 'Karta S/2026/0001' })).toBeVisible();
  await view(page, 'Klienci');
  await details.getByRole('listitem', { name: 'Demo Revelator' }).getByRole('button', { name: 'Przyjmij na serwis' }).click();
  await expect(page.getByRole('form', { name: 'Karta serwisowa' }).getByLabel('Przebieg (km)')).toHaveValue('9999');
});

test('serwis ustala limit i dni zapisów', async ({ page }) => {
  await open(page, `${technician}#serwis`, false);
  await page.getByLabel('Ile rowerów przyjmujesz dziennie').fill('1');
  await page.getByRole('group', { name: 'Czwartek' }).getByRole('checkbox').uncheck();
  await page.getByRole('button', { name: 'Zapisz ustawienia' }).click();
  await expect(page.getByText('Ustawienia zapisane.')).toBeVisible();
  await as(page, 'Klient');
  await view(page, 'Kalendarz');
  // 29 i 30 grudnia mają już wizyty, czwartek jest wyłączony, a piątek to święto.
  await expect(page.locator('.month-grid button:enabled').first()).toHaveAccessibleName(/^sobota, 2 stycznia/);
});
