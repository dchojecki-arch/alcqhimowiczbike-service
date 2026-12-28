import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { open, pick, technician } from './helpers';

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
