import { expect, test, type Page } from '@playwright/test';
import { open, technician } from './helpers';

const toggle = (p: Page) => p.getByRole('switch', { name: 'Dane demonstracyjne' }).first();
const view = (p: Page, name: string) => p.getByRole('navigation', { name: 'Widoki' }).getByRole('button', { name }).click();
async function addClient(p: Page, name: string) {
  await p.getByRole('button', { name: 'Nowy klient' }).click();
  const form = p.getByRole('form', { name: 'Nowy rower' });
  await form.getByLabel('Imię i nazwisko').fill(name);
  await form.getByLabel('Marka').fill('KTM');
  await form.getByLabel('Model', { exact: true }).fill('Scarp');
  await form.getByRole('button', { name: 'Dodaj rower i wydaj numer' }).click();
  const access = p.getByRole('dialog', { name: 'Dane do logowania' });
  const number = await access.locator('dd').first().innerText(), password = await access.getByTestId('password').innerText();
  await access.getByRole('button', { name: 'Gotowe' }).click();
  return { number, password };
}

test('wyłączenie danych demo daje pustą bazę, a wpisy zostają po odświeżeniu i nie mieszają się z przykładowymi', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(toggle(page)).toBeChecked();
  await toggle(page).click();
  await expect(toggle(page)).not.toBeChecked();
  await expect(page.getByText('Twoje wpisy zapisują się tylko w tej przeglądarce')).toBeVisible();
  await page.getByRole('button', { name: /^Wejdź do serwisu/ }).click();
  await expect(page.getByText('Nie ma jeszcze klientów')).toBeVisible();
  const { number, password } = await addClient(page, 'Klient Testowy');
  const list = page.locator('.customers');
  await expect(list.getByRole('button')).toHaveCount(1);

  await page.getByRole('button', { name: 'Przyjmij na serwis' }).click();
  await page.getByLabel('Co zgłasza klient').fill('Trzeszczy suport.');
  await page.getByRole('button', { name: 'Przyjmij i utwórz kartę' }).click();
  await expect(page.locator('.service-card')).toContainText('Trzeszczy suport.');

  await page.reload();
  await expect(toggle(page)).not.toBeChecked();
  await page.getByRole('button', { name: /^Wejdź do serwisu/ }).click();
  await view(page, 'Klienci');
  await expect(list).toContainText('Klient Testowy');
  await expect(page.locator('.bikes')).toContainText('W serwisie');

  await toggle(page).click();
  await expect(toggle(page)).toBeChecked();
  await expect(list).toContainText('Anna Nowak');
  await expect(list).not.toContainText('Klient Testowy');
  await addClient(page, 'Zmyślony Dodatkowy');
  await toggle(page).click();
  await expect(toggle(page)).not.toBeChecked();
  await expect(list.getByRole('button')).toHaveCount(1);
  await expect(list).toContainText('Klient Testowy');

  await page.getByRole('group', { name: 'Panel' }).getByRole('button', { name: 'Klient' }).click();
  await view(page, 'Kalendarz');
  await expect(page.getByText('W serwisie').first()).toBeVisible();
  await page.getByRole('button', { name: 'Konto' }).click();
  await page.getByRole('button', { name: 'Wyloguj się' }).click();
  await page.getByLabel('Numer roweru').fill(number);
  await page.getByLabel('Hasło', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
  await expect(page.getByRole('navigation', { name: 'Widoki' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('własne dane można usunąć po potwierdzeniu, a link z rolą zawsze pokazuje demo', async ({ page }) => {
  await open(page, `${technician}#klienci`, false);
  await toggle(page).click();
  await expect(page.getByText('Nie ma jeszcze klientów')).toBeVisible();
  await addClient(page, 'Do Usunięcia');
  await page.getByRole('button', { name: 'Konto' }).click();
  const account = page.getByRole('dialog', { name: 'Konto' });
  await account.getByRole('button', { name: 'Usuń wszystkie własne dane' }).click();
  await account.getByRole('button', { name: 'Zostaw dane' }).click();
  await account.getByRole('button', { name: 'Usuń wszystkie własne dane' }).click();
  await account.getByRole('button', { name: 'Usuń na zawsze' }).click();
  await page.getByRole('button', { name: /^Wejdź do serwisu/ }).click();
  await expect(page.getByText('Nie ma jeszcze klientów')).toBeVisible();
  await open(page, `${technician}#klienci`, false);
  await expect(toggle(page)).toBeChecked();
  await expect(page.locator('.customers')).toContainText('Anna Nowak');
});
