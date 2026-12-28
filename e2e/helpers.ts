import { expect, test, type Page } from '@playwright/test';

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

/** Klika część w scenie 3D, a nie na liście. Położenie na ekranie bierze z opisów widoku technicznego. */
export async function clickInModel(page: Page, id: string) {
  await settled(page);
  // Technicznie opisana część ma na ekranie punkt, w który celujemy.
  await page.locator('[data-mode=technical]').click();
  await settled(page);
  const label = page.locator(`.labels [data-anchor=${id}]`);
  await expect(label).toBeVisible();
  const at = (await layout(page)) === 'phone'
    ? await label.boundingBox().then((b) => ({ x: b!.x + b!.width / 2, y: b!.y + b!.height / 2 }))
    : await page.locator(`line[data-line=${id}]`).evaluate((l) => { const r = (l as SVGLineElement).ownerSVGElement!.getBoundingClientRect(); return { x: r.x + Number(l.getAttribute('x2')), y: r.y + Number(l.getAttribute('y2')) }; });
  await page.locator('[data-mode=standard]').click();
  await settled(page);
  await (test.info().project.use.hasTouch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
}
