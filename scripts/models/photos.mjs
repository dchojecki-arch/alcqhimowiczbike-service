/** Tworzy miniatury rowerów i zdjęcia demonstracyjne z renderów modeli. Wymaga działającego `npm run dev`. */
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const base = process.env.BASE ?? 'http://localhost:5173';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
await mkdir('public/demo/photos', { recursive: true });

async function capture(model, focus, size) {
  const page = await browser.newPage({ viewport: size });
  await page.goto(`${base}/tools/render.html?q=high&m=${model}`);
  await page.waitForFunction(() => window.store?.getState().model.status === 'ready', null, { timeout: 60_000 });
  // Samo ujęcie kamery, bez zaznaczenia, żeby kolor statusu nie trafił na zdjęcie.
  if (focus) await page.evaluate((id) => window.store.setState((s) => ({ camera: { command: { type: 'focus', id }, nonce: s.camera.nonce + 1 } })), focus);
  await page.waitForTimeout(2500);
  const png = (await page.screenshot()).toString('base64');
  return { page, png };
}
/** Kadruje, opcjonalnie nakłada zabrudzenie i podpis, a potem koduje do WebP. */
const encode = (page, png, { width, height, worn = false, caption = '' }) => page.evaluate(async ({ png, width, height, worn, caption }) => {
  const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode();
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  const g = c.getContext('2d');
  if (worn) g.filter = 'sepia(.55) saturate(1.1) brightness(1.02) contrast(.92)';
  g.drawImage(img, 0, 0, width, height); g.filter = 'none';
  if (worn) {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.globalCompositeOperation = 'overlay';
    for (let i = 0; i < 420; i++) { g.fillStyle = rnd() > 0.35 ? `rgba(122,74,34,${rnd() * 0.42})` : `rgba(12,10,8,${rnd() * 0.5})`; g.beginPath(); g.ellipse(rnd() * width, rnd() * height, rnd() * width * 0.035, rnd() * width * 0.014, rnd() * 3, 0, 7); g.fill(); }
    g.globalCompositeOperation = 'source-over';
  }
  if (caption) { g.font = `500 ${Math.round(width / 46)}px sans-serif`; g.fillStyle = 'rgba(255,255,255,.72)'; g.fillText(caption, width * 0.02, height - width * 0.02); }
  return c.toDataURL('image/webp', 0.82).split(',')[1];
}, { png, width, height, worn, caption });
const save = (path, b64) => writeFile(path, Buffer.from(b64, 'base64'));

const thumbs = (process.env.ONLY?.split(',') ?? ['mountain-bike', 'full-suspension-bike', 'road-bike', 'gravel-bike', 'trekking-bike', 'city-bike', 'ebike']).map((m) => async () => {
  const { page, png } = await capture(m, null, { width: 960, height: 640 });
  await save(`public/models/bicycles/${m}/thumbnail.webp`, await encode(page, png, { width: 480, height: 320 }));
  await page.close();
});
const shots = [['mountain-bike', 'front_tire'], ['mountain-bike', 'front_brake_pads'], ['mountain-bike', 'chain'], ['mountain-bike', 'cassette'], ['mountain-bike', 'rear_derailleur'], ['city-bike', 'lights_rear']].map(([m, id]) => async () => {
  const { page, png } = await capture(m, id, { width: 1200, height: 900 });
  for (const worn of [true, false]) {
    const name = `public/demo/photos/${id}-${worn ? 'before' : 'after'}`;
    await save(`${name}.webp`, await encode(page, png, { width: 1200, height: 900, worn, caption: 'Render demonstracyjny' }));
    await save(`${name}-s.webp`, await encode(page, png, { width: 420, height: 315, worn }));
  }
  await page.close();
});
const jobs = process.env.ONLY ? thumbs : [...thumbs, ...shots];
await Promise.all([0, 1, 2].map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await j(); }));
await browser.close();
