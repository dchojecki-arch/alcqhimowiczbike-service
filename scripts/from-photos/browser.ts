import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium, type Page } from '@playwright/test';

export async function dataUrl(path: string) {
  const type = ({ '.png': 'image/png', '.webp': 'image/webp' } as Record<string, string>)[extname(path).toLowerCase()] ?? 'image/jpeg';
  return `data:${type};base64,${(await readFile(path)).toString('base64')}`;
}

declare global { var __zdjecia: Record<string, HTMLImageElement> | undefined }

/** Zdjęcie trafia do przeglądarki raz i zostaje tam rozkodowane. Kolejne kroki biorą je z `__zdjecia` po nazwie. */
export function photoStore(page: Page, dir: string) {
  const sizes = new Map<string, Promise<[number, number]>>();
  return (file: string) => {
    let size = sizes.get(file);
    if (!size) {
      size = dataUrl(join(dir, file)).then((src) => page.evaluate(async ({ file, src }) => {
        const i = new Image(); i.src = src; await i.decode();
        (globalThis.__zdjecia ??= {})[file] = i;
        return [i.naturalWidth, i.naturalHeight] as [number, number];
      }, { file, src }));
      sizes.set(file, size);
    }
    return size;
  };
}

/** Strona w przeglądarce bez okna. tsx dopisuje do funkcji pomocnik __name, którego przeglądarka nie zna. */
export async function openPage(scale = 1) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ deviceScaleFactor: scale });
  await page.addInitScript('globalThis.__name = (f) => f');
  await page.goto('about:blank');
  return { browser, page };
}
