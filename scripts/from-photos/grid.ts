/**
 * Wycinek zdjęcia z siatką pikseli, żeby odczytać współrzędne punktów.
 * npx tsx scripts/from-photos/grid.ts zdjecie.jpg wynik.png [x0 y0 x1 y1]
 */
import { writeFile } from 'node:fs/promises';
import { dataUrl, openPage } from './browser';

const [, , input, output, ...box] = process.argv;
if (!input || !output) throw new Error('Podaj zdjęcie i plik wynikowy.');
const { browser, page } = await openPage();
const png = await page.evaluate(async ({ src, box }) => {
  const img = new Image(); img.src = src; await img.decode();
  const [x0, y0, x1, y1] = box.length === 4 ? box as [number, number, number, number] : [0, 0, img.naturalWidth, img.naturalHeight];
  const w = x1 - x0, h = y1 - y0, k = 1500 / Math.max(w, h);
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(img, x0, y0, w, h, 0, 0, c.width, c.height);
  const step = [5, 10, 20, 50, 100, 200, 500].find((s) => s * k >= 70) ?? 1000;
  g.font = '15px sans-serif'; g.lineWidth = 1;
  const label = (t: string, x: number, y: number) => { g.fillStyle = '#000b'; g.fillRect(x, y, g.measureText(t).width + 6, 18); g.fillStyle = '#ff0'; g.fillText(t, x + 3, y + 14); };
  g.strokeStyle = '#ffff0070';
  for (let x = Math.ceil(x0 / step) * step; x < x1; x += step) { g.beginPath(); g.moveTo((x - x0) * k, 0); g.lineTo((x - x0) * k, c.height); g.stroke(); label(String(x), (x - x0) * k + 1, 0); label(String(x), (x - x0) * k + 1, c.height - 18); }
  for (let y = Math.ceil(y0 / step) * step; y < y1; y += step) { g.beginPath(); g.moveTo(0, (y - y0) * k); g.lineTo(c.width, (y - y0) * k); g.stroke(); label(String(y), 0, (y - y0) * k + 1); label(String(y), c.width - 40, (y - y0) * k + 1); }
  return c.toDataURL('image/png').split(',')[1]!;
}, { src: await dataUrl(input), box: box.map(Number) });
await writeFile(output, Buffer.from(png, 'base64'));
await browser.close();
