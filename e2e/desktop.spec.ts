import { expect, test } from '@playwright/test';
import { distance, open, pick, settled, stage, technician } from './helpers';

test('bez WebGL działa schemat i komplet funkcji', async ({ page }) => {
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, t: string, ...a: unknown[]) { return /webgl/.test(t) ? null : (get as (...x: unknown[]) => unknown).call(this, t, ...a); } as never; });
  const chunks: string[] = [];
  page.on('request', (r) => chunks.push(r.url()));
  await page.goto('/?rola=klient');
  await expect(page.locator('.schematic')).toBeVisible();
  expect(chunks.some((u) => /BicycleCanvas|\.glb/.test(u))).toBe(false);
  await page.locator('[data-shape=down_tube]').first().click();
  await expect(page.getByRole('heading', { level: 2, name: 'Rura dolna' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zgłoś problem' })).toBeVisible();
});

test('błąd pobrania modelu można ponowić bez utraty danych', async ({ page }) => {
  await page.route('**/*.glb', (r) => r.abort());
  await page.goto('/?rola=klient');
  await expect(page.getByText('Nie udało się wczytać modelu 3D')).toBeVisible();
  await pick(page, 'chain', 'Łańcuch');
  await page.unroute('**/*.glb');
  await page.getByRole('button', { name: 'Spróbuj ponownie' }).click();
  await expect(stage(page)).toHaveAttribute('data-model', 'ready');
});

test('utrata kontekstu WebGL przełącza na schemat', async ({ page }) => {
  await open(page);
  await page.locator('canvas').evaluate((c: HTMLCanvasElement) => c.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
  await expect(page.locator('.schematic')).toBeVisible();
});

test('obsługa klawiaturą', async ({ page }) => {
  await open(page);
  await stage(page).focus();
  await settled(page);
  const angle = await stage(page).getAttribute('data-camera-azimuth');
  await page.keyboard.press('ArrowRight');
  await settled(page);
  expect(await stage(page).getAttribute('data-camera-azimuth')).not.toBe(angle);
  const d = await distance(page);
  await page.keyboard.press('+');
  await settled(page);
  expect(await distance(page)).toBeLessThan(d);
  await page.locator('[data-component=saddle]').focus();
  await page.keyboard.press('Enter');
  await page.getByRole('tab', { name: 'Przegląd' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Historia' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { level: 2, name: 'Demo Trail 29' })).toBeVisible();
});

test('korekta zostawia widoczną poprzednią wersję', async ({ page }) => {
  await open(page, technician);
  await pick(page, 'cassette', 'Kaseta');
  await page.getByRole('tab', { name: 'Historia' }).click();
  await page.locator('.timeline-head').first().click();
  await page.getByRole('button', { name: 'Popraw wpis' }).click();
  await page.getByLabel('Powód korekty').fill('Zła ocena zużycia');
  await page.getByLabel('Status po usłudze').selectOption('ATTENTION');
  await page.getByRole('button', { name: 'Zapisz korektę' }).click();
  await expect(page.locator('.panel-head')).toContainText('Wymaga kontroli');
  if (!(await page.locator('.entry').isVisible())) await page.locator('.timeline-head').first().click();
  await page.getByText('Wpis poprawiony').click();
  await expect(page.locator('.revisions')).toContainText('Zła ocena zużycia');
  await expect(page.locator('.revisions')).toContainText('zużyty');
});

test('szkic wpisu przeżywa wybór innej części', async ({ page }) => {
  await open(page, technician);
  await pick(page, 'chain', 'Łańcuch');
  await page.getByRole('button', { name: 'Dodaj wpis serwisowy' }).click();
  await page.getByLabel('Opis czynności').fill('Niedokończony opis');
  await pick(page, 'saddle', 'Siodło');
  await pick(page, 'chain', 'Łańcuch');
  await page.getByRole('button', { name: 'Dodaj wpis serwisowy' }).click();
  await expect(page.getByLabel('Opis czynności')).toHaveValue('Niedokończony opis');
});

test('książkę serwisową można pobrać jako PDF', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Książka serwisowa' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Pobierz PDF' }).click()]);
  expect(file.suggestedFilename()).toBe('ksiazka-serwisowa-trail-29.pdf');
});

test('tryby zmieniają się bez przeładowania i szanują ograniczenie ruchu', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  let loads = 0;
  page.on('load', () => loads++);
  for (const m of ['exploded', 'component', 'service', 'technical', 'standard']) { await page.locator(`[data-mode=${m}]`).click(); await expect(page.locator(`[data-mode=${m}]`)).toHaveAttribute('aria-pressed', 'true'); }
  await page.locator('[data-mode=service]').click();
  await expect(page.locator('.label', { hasText: 'Kaseta' })).toContainText('Zużyty');
  expect(loads).toBe(0);
  // Bez animacji kamera jest na miejscu od razu.
  await page.locator('[data-component=saddle]').click();
  await page.waitForTimeout(120);
  const d = await distance(page);
  await page.waitForTimeout(400);
  expect(await distance(page)).toBeCloseTo(d, 1);
});

for (const [id, name] of [['bic_ebike', 'Silnik'], ['bic_road', 'Przednia przerzutka'], ['bic_gravel', 'Widelec'], ['bic_city', 'Dzwonek'], ['bic_full', 'Wahacz'], ['bic_trek', 'Bagażnik']] as const)
  test(`inny typ roweru: ${id}`, async ({ page }) => {
    const errors = await open(page, `${technician}&rower=${id}`);
    await expect(stage(page)).toHaveAttribute('data-model', 'ready');
    const part = page.locator('.part-name', { hasText: new RegExp(`^${name}`) }).first();
    await part.click();
    await expect(page.getByRole('heading', { level: 2 })).toContainText(name);
    expect(errors).toEqual([]);
  });

test('damper w modelu 3D przyjmuje kliknięcie', async ({ page }) => {
  await open(page, `${technician}&rower=bic_full`);
  await pick(page, 'rear_shock', 'Damper');
  await settled(page);
  // Kamera ustawia część na środku wolnego miejsca. Kliknięcie obok zmieniłoby wybór albo go usunęło.
  const [list, panel, dock] = await Promise.all(['.list', '.side', '.dock'].map(async (s) => (await page.locator(s).first().boundingBox())!));
  const top = (await stage(page).boundingBox())!.y;
  await page.mouse.click((list!.x + list!.width + panel!.x) / 2, (top + dock!.y) / 2);
  await page.waitForTimeout(400);
  await expect(page.getByRole('heading', { level: 2, name: 'Damper' })).toBeVisible();
  await page.mouse.click(list!.x + list!.width + 24, dock!.y - 24);
  await expect(page.getByRole('heading', { level: 2, name: 'Damper' })).toBeHidden();
});
