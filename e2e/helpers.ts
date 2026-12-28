import { expect, type Page } from '@playwright/test';

export const stage = (p: Page) => p.locator('.stage');
export const layout = (p: Page) => p.locator('.explorer').getAttribute('data-layout');
export async function open(p: Page, query = '?rola=klient', explorer = true) {
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`/${query}`);
  if (!explorer) { await expect(p.getByRole('navigation', { name: 'Widoki' })).toBeVisible({ timeout: 45_000 }); return errors; }
  await expect(stage(p)).toHaveAttribute('data-model', /ready|missing|error/, { timeout: 45_000 });
  return errors;
}
export async function openList(p: Page) {
  const l = await layout(p);
  if (l === 'tablet' && !(await p.locator('.list').isVisible())) await p.getByRole('button', { name: 'Lista części' }).click();
  if (l === 'phone') await p.locator('.sheet-tabs').getByRole('button', { name: 'Lista części' }).click();
}
export async function pick(p: Page, id: string, name: string) {
  await openList(p);
  await p.locator(`[data-component=${id}]`).click();
  await expect(p.getByRole('heading', { level: 2, name })).toBeVisible();
}
export const distance = async (p: Page) => Number(await stage(p).getAttribute('data-camera-distance'));
/** Czeka, aż kamera się zatrzyma. */
export async function settled(p: Page) {
  let last = '';
  await expect(async () => { const now = `${await stage(p).getAttribute('data-camera-distance')}/${await stage(p).getAttribute('data-camera-azimuth')}`; const same = now === last; last = now; expect(same).toBe(true); }).toPass({ intervals: [350], timeout: 15_000 });
}
export const technician = '?rola=serwisant';
