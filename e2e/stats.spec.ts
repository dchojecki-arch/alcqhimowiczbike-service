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

test('wykres 3D zmienia dane, obraca się i wybiera miesiąc, a bez WebGL zostaje płaski', async ({ page }) => {
  const errors = await open(page, `${technician}#pulpit`, false);
  const chart = page.locator('.bars'), read = chart.locator('.bars-read');
  await chart.scrollIntoViewIfNeeded();
  await expect(chart.locator('canvas')).toBeVisible();
  await chart.getByRole('button', { name: 'Kwoty', exact: true }).click();
  await expect(chart.getByRole('button', { name: /^wrzesień 2026: kosztorysy 89 zł, wykonane serwisy [\d\s,]+ zł$/ })).toHaveCount(1);
  await chart.getByRole('button', { name: 'Nowi', exact: true }).click();
  const may = chart.getByRole('button', { name: 'maj 2026: konta klientów 1, rowery 2' });
  await may.click();
  await expect(read).toContainText('maj 2026');
  await expect(may).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(1500);
  const before = (await may.boundingBox())!, box = (await chart.locator('canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 60); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 90, box.y + 60, { steps: 5 }); await page.mouse.up();
  await expect.poll(async () => Math.abs((await may.boundingBox())!.y - before.y)).toBeGreaterThan(2);
  await expect(read).toContainText('maj 2026');
  expect(errors).toEqual([]);

  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...a: unknown[]) { return kind.startsWith('webgl') ? null : (get as (...x: unknown[]) => unknown).call(this, kind, ...a); } as typeof get; });
  await page.reload();
  await expect(chart.locator('.chart')).toBeVisible();
  await expect(chart.locator('canvas')).toHaveCount(0);
});
