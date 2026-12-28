import { expect, test } from '@playwright/test';
import { distance, layout, open, openList, pick, settled, stage, technician } from './helpers';

test('model wczytuje się, wybór części przybliża kamerę, a reset przywraca widok', async ({ page }) => {
  const errors = await open(page);
  await expect(page.getByText('Dane demonstracyjne')).toBeVisible();
  await settled(page);
  const far = await distance(page);
  await pick(page, 'rear_derailleur', 'Tylna przerzutka');
  await expect.poll(() => distance(page)).toBeLessThan(far * 0.8);
  await page.getByRole('button', { name: 'Przywróć widok początkowy' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Tylna przerzutka' })).toHaveCount(0);
  await expect.poll(() => distance(page)).toBeGreaterThan(far * 0.9);
  expect(errors).toEqual([]);
});

test('kliknięcie roweru wybiera część', async ({ page }) => {
  await open(page);
  await settled(page);
  // Technicznie opisana część ma na ekranie punkt, w który celujemy.
  await page.locator('[data-mode=technical]').click();
  await settled(page);
  const label = page.locator('.labels [data-anchor=saddle]');
  await expect(label).toBeVisible();
  const at = (await layout(page)) === 'phone'
    ? await label.boundingBox().then((b) => ({ x: b!.x + b!.width / 2, y: b!.y + b!.height / 2 }))
    : await page.locator('line[data-line=saddle]').evaluate((l) => { const r = (l as SVGLineElement).ownerSVGElement!.getBoundingClientRect(); return { x: r.x + Number(l.getAttribute('x2')), y: r.y + Number(l.getAttribute('y2')) }; });
  await page.locator('[data-mode=standard]').click();
  await settled(page);
  await (test.info().project.use.hasTouch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
  await expect(page.getByRole('heading', { level: 2, name: 'Siodło' })).toBeVisible();
});

test('przyciski zbliżenia zmieniają odległość kamery', async ({ page }) => {
  await open(page);
  await settled(page);
  const d = await distance(page);
  await page.getByRole('button', { name: 'Przybliż' }).click();
  await expect.poll(() => distance(page)).toBeLessThan(d);
});

test('klient widzi historię i zdjęcia, ale nie ma narzędzi serwisanta', async ({ page }) => {
  await open(page);
  await pick(page, 'front_tire', 'Przednia opona');
  await expect(page.getByRole('button', { name: 'Dodaj wpis serwisowy' })).toHaveCount(0);
  await expect(page.getByText('Zmień status bez usługi')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Historia' }).click();
  await page.locator('.timeline-head').first().click();
  await expect(page.locator('.entry')).toContainText('249,00');
  await expect(page.getByRole('button', { name: 'Popraw wpis' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Zdjęcia' }).click();
  await expect(page.locator('#photo-input')).toHaveCount(0);
  await page.getByRole('button', { name: 'Porównaj przed i po' }).click();
  await page.getByRole('slider').fill('20');
  await expect(page.locator('.compare')).toHaveAttribute('style', /20%/);
  await page.getByRole('button', { name: 'Zamknij porównanie' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('klient zgłasza problem i nie zmienia tym statusu', async ({ page }) => {
  await open(page);
  await pick(page, 'cassette', 'Kaseta');
  await page.getByRole('button', { name: 'Zgłoś problem' }).click();
  await page.getByRole('button', { name: 'Zgłoś problem' }).click();
  await expect(page.getByText('Opisz problem (co najmniej 5 znaków)')).toBeVisible();
  await page.getByLabel('Opis').fill('Łańcuch przeskakuje na podjeździe');
  await page.getByRole('button', { name: 'Zgłoś problem' }).click();
  await expect(page.locator('.note-issue')).toContainText('Łańcuch przeskakuje');
  await expect(page.locator('.panel-head')).toContainText('Zużyty');
});

test('serwisant dodaje wpis ze zdjęciem, a status i historia się aktualizują', async ({ page }) => {
  await open(page, technician);
  await pick(page, 'cassette', 'Kaseta');
  await page.getByRole('button', { name: 'Dodaj wpis serwisowy' }).click();
  await page.getByRole('button', { name: 'Sprawdź wpis' }).click();
  await expect(page.getByText('Wybierz diagnozę')).toBeVisible();
  await page.locator('.diagnosis label', { hasText: 'Wymieniony' }).click();
  await page.getByLabel('Opis czynności').fill('Założono nową kasetę');
  await page.getByLabel('Nazwa', { exact: true }).fill('Kaseta 12-rzędowa');
  await page.getByLabel('Koszt (zł)').fill('289,00');
  await page.locator('#entry-photos').setInputFiles('public/demo/photos/chain-after.webp');
  await expect(page.locator('.pending li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Sprawdź wpis' }).click();
  const save = page.getByRole('button', { name: 'Zapisz wpis' });
  await expect(save).toBeDisabled();
  await page.locator('#approve-entry').check();
  await save.click();
  await expect(page.locator('.panel-head')).toContainText('Wymieniony');
  await page.getByRole('tab', { name: 'Historia' }).click();
  await page.locator('.timeline-head').first().click();
  await expect(page.locator('.entry')).toContainText('Założono nową kasetę');
  await expect(page.locator('.entry .photo-grid img')).toHaveCount(1);
});

test('rower bez modelu 3D ma pełną historię', async ({ page }) => {
  await open(page, `${technician}&rower=bic_nomodel`);
  await expect(page.getByText('Ten rower nie ma jeszcze modelu 3D')).toBeVisible();
  await pick(page, 'chain', 'Łańcuch');
  await page.getByRole('tab', { name: 'Historia' }).click();
  await expect(page.locator('.timeline')).toContainText('Wydłużenie 0,5%');
  await page.getByRole('tab', { name: 'Zdjęcia' }).click();
  await expect(page.getByText('Brak zdjęć')).toBeVisible();
  await page.getByRole('tab', { name: 'Dane techniczne' }).click();
  await expect(page.getByText('Brak danych').first()).toBeVisible();
});

test('strona nie wychodzi poza ekran', async ({ page }) => {
  await open(page);
  await openList(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await expect(stage(page)).toBeVisible();
});
