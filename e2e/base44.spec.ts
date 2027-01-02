import { expect, test, type Page } from '@playwright/test';
import { hashPassword } from '../src/backend/passwords';
import { pick, stage } from './helpers';

/** Wersja dla Base44: zbudowany projekt działa w środowisku Workers, a platformę zastępuje base44/platform.ts. */
const API = '/api/public-routes/serwis';
async function signIn(page: Page, login: string, password: string) {
  await page.getByLabel('Numer klienta').fill(login);
  await page.getByLabel('Hasło', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Zaloguj się' }).click();
}
async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Konto' }).click();
  await page.getByRole('button', { name: 'Wyloguj się' }).click();
  await expect(page.getByLabel('Numer klienta')).toBeVisible();
}
const nav = (page: Page) => page.getByRole('navigation', { name: 'Widoki' });
async function addCustomer(page: Page, name: string, model: string) {
  await nav(page).getByRole('button', { name: 'Klienci' }).click();
  const form = page.getByRole('form', { name: 'Nowy rower' }), start = page.getByRole('button', { name: 'Nowy klient' });
  // Pusty serwis od razu otwiera formularz pierwszego klienta.
  await expect(form.or(start)).toBeVisible();
  if (await start.isVisible()) await start.click();
  await form.getByLabel('Imię i nazwisko').fill(name);
  await form.getByLabel('Marka').fill('KTM');
  await form.getByLabel('Model', { exact: true }).fill(model);
  await form.getByRole('button', { name: 'Dodaj klienta i wydaj hasło' }).click();
  const card = page.getByRole('dialog', { name: 'Dane do logowania' });
  await expect(card).toContainText(name);
  const login = await card.locator('dd').first().innerText(), password = await card.getByTestId('password').innerText();
  await card.getByRole('button', { name: 'Gotowe' }).click();
  return { login, password };
}

test('od pustego serwisu do klienta z własnym rowerem, a dane demo nic nie psują', async ({ page, context }, info) => {
  test.setTimeout(150_000);
  const errors: string[] = [], phone = info.project.name.endsWith('telefon'), tag = phone ? 'T' : 'K';
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = (n: string) => page.screenshot({ path: `test-results/base44-${phone ? 'telefon' : 'komputer'}-${n}.png` });

  // Konto admina zakładamy tak jak w prawdziwym projekcie: skrót hasła wpisany wprost do bazy.
  const admin = { login: `admin-${tag.toLowerCase()}`, password: 'haslo-admina-testowe' }, key = `usr_admin_${tag}`, api = 'http://localhost:4174/api/apps/6b3401a0a11ff5148ef614cd/entities', headers = { authorization: 'Bearer wlasciciel' };
  await context.request.post(`${api}/Account/bulk`, { headers, data: [{ key, name: 'Admin', role: 'technician' }] });
  await context.request.post(`${api}/Credential/bulk`, { headers, data: [{ key, login: admin.login, passwordHash: await hashPassword(admin.password), changedAt: new Date().toISOString() }] });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Zaloguj się' })).toBeVisible();
  await expect(page.getByRole('button', { name: /właściciela|Google/ })).toHaveCount(0);
  await expect(page.getByText('Dane do wypróbowania')).toHaveCount(0);
  await shot('1-start');
  await signIn(page, admin.login.toUpperCase(), admin.password);
  await expect(page.getByRole('heading', { name: 'Klienci i rowery' }).or(stage(page))).toBeVisible();
  await shot('2-klienci');

  // Kalendarz działa, zanim powstanie pierwszy klient.
  await nav(page).getByRole('button', { name: 'Kalendarz' }).click();
  // Wizyta jest na dziś, więc w święto serwis najpierw otwiera ten dzień. Drugi projekt testów mógł go już otworzyć.
  const now = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: /Dziś/ }) }), closed = now.getByRole('button', { name: /Otwórz ten dzień/ });
  await expect(closed.or(now.getByRole('button', { name: /Zapisz klienta/ }))).toBeVisible();
  if (await closed.isVisible()) { await closed.click(); await expect(closed).toHaveCount(0); }
  await page.getByRole('button', { name: 'Zapisz klienta', exact: true }).click();
  const quick = page.getByRole('dialog', { name: 'Zapis na serwis' });
  await quick.getByLabel('Imię lub nazwisko').fill(`Telefon ${tag}`);
  await quick.getByLabel('Usługa').selectOption('Mały serwis');
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
  await quick.getByLabel('Dzień').fill(today);
  await quick.getByLabel('Godzina').fill('12:00');
  await shot('2a-szybki-zapis');
  await quick.getByRole('button', { name: 'Zapisz wizytę' }).click();
  await expect(page.locator('.visit', { hasText: `Telefon ${tag}` })).toBeVisible();
  await page.reload();
  await expect(page.locator('.visit', { hasText: `Telefon ${tag}` })).toBeVisible();
  await page.locator('.visit', { hasText: `Telefon ${tag}` }).click();
  const visit = page.getByRole('dialog', { name: 'Wizyta' });
  await visit.getByRole('button', { name: 'Edytuj kroki i notatkę' }).click();
  await visit.getByLabel('Dodaj usługę z cennika').selectOption({ label: 'Zalanie i odpowietrzenie hamulców hydraulicznych, 80 zł' });
  await visit.getByLabel('Notatka dla serwisanta').fill('Wymienić klocki, jeśli są zużyte.');
  await shot('2b-kroki');
  await visit.getByRole('button', { name: 'Zapisz kroki' }).click();
  await expect(visit.locator('.total')).toContainText('280,00');
  await page.reload();
  await page.locator('.visit', { hasText: `Telefon ${tag}` }).click();
  await expect(visit.locator('.total')).toContainText('280,00');
  await expect(visit).toContainText('Wymienić klocki, jeśli są zużyte.');
  await shot('2c-kosztorys');
  await visit.getByRole('button', { name: 'Zamknij' }).click();

  const anna = await addCustomer(page, `Ewa Pierwsza ${tag}`, 'Scarp'), piotr = await addCustomer(page, `Adam Drugi ${tag}`, 'Chicago');
  expect(anna.login).toMatch(/^KL-\d{6}$/);

  await nav(page).getByRole('button', { name: 'Rower' }).click();
  const id = await page.locator('#bike option', { hasText: `Ewa Pierwsza ${tag}` }).getAttribute('value');
  await page.locator('#bike').selectOption(id!);
  await expect(stage(page)).toHaveAttribute('data-model', 'ready', { timeout: 45_000 });
  await pick(page, 'chain', 'Łańcuch');
  await page.getByRole('button', { name: 'Dodaj wpis serwisowy' }).click();
  await page.locator('.diagnosis label', { hasText: 'Do obserwacji' }).click();
  await page.getByLabel('Opis czynności').fill('Łańcuch wyczyszczony');
  await page.locator('#entry-photos').setInputFiles('public/demo/photos/chain-before.webp');
  await expect(page.locator('.pending li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Sprawdź wpis' }).click();
  await page.locator('#approve-entry').check();
  await page.getByRole('button', { name: 'Zapisz wpis' }).click();
  await expect(page.locator('.panel-head')).toContainText('Wymaga kontroli');

  // Model „Twój rower w 3D” przechodzi całą drogę: plik w prywatnym magazynie, a potem scena klienta.
  await nav(page).getByRole('button', { name: 'Paszport' }).click();
  const model3d = page.getByRole('region', { name: 'Twój rower w 3D' });
  await model3d.getByRole('button', { name: 'Potwierdź wpłatę 49 zł' }).click();
  await page.getByRole('button', { name: 'Tak, wpłata przyjęta' }).click();
  await model3d.locator('input[type=file]').setInputFiles('public/models/bicycles/full-suspension-bike/model.glb');
  await expect(model3d.getByText('Wgraj nową wersję')).toBeVisible();
  await shot('2d-model');

  // Dane demo: inni ludzie na ekranie i ani jednego zapytania do bazy.
  const toggle = page.getByRole('switch', { name: 'Dane demo' });
  await toggle.click();
  await expect(page.locator('#bike')).toContainText('Anna Nowak');
  await expect(page.locator('#bike')).not.toContainText('Ewa Pierwsza');
  const sent: string[] = [];
  page.on('request', (r) => { if (r.url().includes(API) || r.url().includes('_serverFn')) sent.push(r.url()); });
  const demo = await addCustomer(page, 'Zmyślona Osoba', 'Demo');
  await expect(page.getByRole('button', { name: 'Konto' })).toBeInViewport({ ratio: 1 });
  await shot('3-demo');
  expect(sent).toEqual([]);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await expect(page.locator('#bike')).toContainText('Ewa Pierwsza');
  await expect(page.locator('#bike')).not.toContainText(/Anna Nowak|Zmyślona/);
  await shot('4-prawdziwe');

  await signOut(page);
  await signIn(page, demo.login, demo.password);
  await expect(page.getByRole('alert')).toBeVisible();
  await signIn(page, piotr.login, piotr.password);
  await expect(page.locator('#bike option')).toHaveCount(1);
  expect((await context.request.get(`${API}/bicycles/${id}/components`)).status()).toBe(404);
  await signOut(page);

  const own = page.waitForResponse((r) => r.url().includes(`${API}/models/${id}/`));
  await signIn(page, anna.login.toLowerCase().replace('-', ' '), anna.password);
  const modelFile = await own;
  expect(modelFile.status()).toBe(200);
  expect((await context.request.get(modelFile.url(), { headers: { cookie: '' } })).status()).toBe(401);
  await expect(page.locator('#bike')).toContainText('Scarp');
  await expect(page.locator('#bike option')).toHaveCount(1);
  await expect(nav(page).getByRole('button', { name: 'Klienci' })).toHaveCount(0);
  await expect(toggle).toHaveCount(0);
  await expect(stage(page)).toHaveAttribute('data-model', 'ready', { timeout: 45_000 });
  await pick(page, 'chain', 'Łańcuch');
  await expect(page.locator('.panel-head')).toContainText('Wymaga kontroli');
  await page.getByRole('tab', { name: 'Zdjęcia' }).click();
  const img = page.locator('.photo-grid img').first();
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
  await shot('5-klient');
  expect((await context.request.get(await img.evaluate((i: HTMLImageElement) => i.src), { headers: { cookie: '' } })).status()).toBe(401);
  expect((await context.request.get(`${API}/stats`)).status()).toBe(403);
  await signOut(page);

  // Pulpit liczy dwóch klientów, którzy przed chwilą weszli do aplikacji.
  await signIn(page, admin.login, admin.password);
  await nav(page).getByRole('button', { name: 'Pulpit' }).click();
  const visits = page.getByRole('region', { name: 'Miesiąc', exact: true }).locator('.stat', { hasText: 'Wejścia klientów' });
  await expect.poll(async () => Number(await visits.locator('strong').textContent())).toBeGreaterThanOrEqual(2);
  await shot('6-pulpit');
  expect(errors).toEqual([]);
});

test('podgląd, który blokuje ciasteczka: właściciel wchodzi, pracuje i wychodzi', async ({ page, request }, info) => {
  test.skip(info.project.name.endsWith('telefon'), 'Wystarczy jedna przeglądarka.');
  // Zapytanie idzie poza przeglądarką, bez ciasteczek w obie strony.
  await page.route('**/_serverFn/**', async (route) => {
    const q = route.request(), { cookie: _, ...headers } = q.headers();
    const r = await fetch(q.url(), { method: 'POST', headers, body: q.postData() });
    await route.fulfill({ status: r.status, headers: { 'content-type': r.headers.get('content-type')!, 'x-tss-serialized': r.headers.get('x-tss-serialized') ?? '' }, body: await r.text() });
  });
  // W edytorze Base44 właściciel jest już zalogowany.
  await page.goto('/?access_token=wlasciciel');
  await page.getByRole('button', { name: 'Wejście właściciela serwisu' }).click();
  await addCustomer(page, 'Bez Ciasteczek', 'Test');
  expect(await page.context().cookies()).toEqual([]);
  await signOut(page);
  expect((await request.post(`${API}/auth/owner`, { data: {} })).status()).toBe(405);
});
