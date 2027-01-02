import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { chromium } from '@playwright/test';

export async function dataUrl(path: string) {
  const type = ({ '.png': 'image/png', '.webp': 'image/webp' } as Record<string, string>)[extname(path).toLowerCase()] ?? 'image/jpeg';
  return `data:${type};base64,${(await readFile(path)).toString('base64')}`;
}

/** Strona w przeglądarce bez okna. tsx dopisuje do funkcji pomocnik __name, którego przeglądarka nie zna. */
export async function openPage(scale = 1) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ deviceScaleFactor: scale });
  await page.addInitScript('globalThis.__name = (f) => f');
  await page.goto('about:blank');
  return { browser, page };
}
