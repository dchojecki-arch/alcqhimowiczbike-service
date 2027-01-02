/**
 * Składa model 3D roweru z punktów wskazanych na zdjęciach.
 * npx tsx scripts/from-photos/build.ts folder/rower.json [folder wynikowy]
 * Dopisek --pelne daje porównania w rozdzielczości zdjęć.
 * Zdjęcia leżą w folderze „zdjecia” obok pliku rower.json.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { build } from 'vite';
import { COMPONENT_REGISTRY } from '../../src/domain/registry';
import type { BikeSpec, TracedFrame } from '../models/bike';
import { writeModel } from '../models/write';
import { openPage, photoStore } from './browser';
import { locateCloseUps, makeDecals, startPictures } from './decals';
import { cameraMatrix, fit, PIVOT } from './fit';
import { readInput } from './input';
import { traceFrame } from './trace';
import type { Shot, ViewerData } from './viewer';

const [input, folder] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!input) throw new Error('Podaj plik rower.json.');
const photosDir = join(dirname(input), 'zdjecia');
const out = folder ?? join(dirname(input), 'wynik');
await mkdir(out, { recursive: true });

const { data, base, photos } = await readInput(input);
const { browser, page } = await openPage(2);
const photo = photoStore(page, photosDir);
const sizes = await Promise.all(photos.map((p) => photo(p.plik)));
// Pion, poziom i zmniejszona kopia są w porządku, przycięte zdjęcie nie: ogniskowa liczy się od dłuższego boku.
const ratio = (s: [number, number]) => Math.max(...s) / Math.min(...s);
const odd = photos.filter((_, i) => Math.abs(ratio(sizes[i]!) / ratio(sizes[0]!) - 1) > 0.01);
if (odd.length) throw new Error(`Zdjęcia muszą mieć te same proporcje i nie mogą być przycięte. Inne niż pierwsze: ${odd.map((p) => p.plik).join(', ')}.`);

const pictures = await startPictures(data.naklejki, page, photo);
// Dopasowanie zajmuje cały wątek, więc najpierw oddajemy przeglądarce jej pracę.
await new Promise((r) => setTimeout(r, 50));
const result = fit(photos, base, sizes);
const shape = result.shape;
const traced: TracedFrame | undefined = data.rama_ze_zdjecia && traceFrame(data.rama_ze_zdjecia, result.poses);
const spec: BikeSpec = { ...base, ...shape, traced };
const closeUps = locateCloseUps(data.zblizenia, spec, result, await Promise.all(data.zblizenia.map((c) => photo(c.plik))));
const decals = await makeDecals(data.naklejki, spec, [...result.poses, ...closeUps], pictures);
await writeModel(spec, { dir: out, label: data.nazwa, demo: false, copyright: data.nazwa, thumbnail: null, bicycleType: data.typ, light: true }, decals);

const mm = (k: keyof typeof result.shape) => `${Math.round(result.shape[k] * 1000)} mm ± ${Math.max(1, Math.round(result.deviation[k] * 1000))}`;
const deg = (k: 'ha' | 'sa') => `${result.shape[k].toFixed(1)}° ± ${result.deviation[k].toFixed(1)}`;
const wymiary: [string, string][] = [
  ['Rozstaw osi', `${Math.round(result.wheelbase * 1000)} mm`], ['Zasięg ramy', mm('reach')], ['Wysokość ramy', mm('stack')], ['Rura podsiodłowa', mm('seatTube')], ['Tylne widełki', mm('cs')],
  ['Kąt główki', deg('ha')], ['Kąt podsiodłowy', deg('sa')], ['Wysokość siodła', mm('saddleHeight')], ['Mostek', mm('stem')], ['Kierownica', mm('barWidth')],
];
const viewer: ViewerData = { glb: (await readFile(join(out, 'model.glb'))).toString('base64'), czesci: Object.fromEntries(COMPONENT_REGISTRY.map((r) => [r.componentId, r.displayName])), wymiary };
const here = import.meta.dirname;
const bundle = await build({ configFile: false, logLevel: 'error', build: { write: false, target: 'esnext', rollupOptions: { input: join(here, 'viewer.ts') } } });
const first = Array.isArray(bundle) ? bundle[0]! : bundle;
const code = 'output' in first ? first.output.find((o) => o.type === 'chunk')!.code : '';
const safe = (s: string) => s.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--');
const title = data.nazwa.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
const html = (await readFile(join(here, 'viewer.html'), 'utf8')).replaceAll('__TYTUL__', () => title)
  .replace('__DANE__', () => JSON.stringify(viewer).replaceAll('<', '\\u003c')).replace('__KOD__', () => safe(code));
await writeFile(join(out, 'podglad.html'), html);

/** Rysuje model okiem aparatu z każdego zdjęcia i kładzie go obok oryginału. */
await page.setViewportSize({ width: 1280, height: 800 });
page.on('pageerror', (e) => { throw e; });
await page.setContent(html);
await page.waitForFunction(() => window.__gotowe === true);
const axis: Shot['axis'] = [-Math.cos((shape.ha * Math.PI) / 180), Math.sin((shape.ha * Math.PI) / 180), 0];
// Do oceny wystarcza dłuższy bok 1600 px. Pełną ostrość daje dopisek --pelne.
const limit = process.argv.includes('--pelne') ? Infinity : 1600;
for (const [i, p] of result.poses.entries()) {
  const k = Math.min(1, limit / Math.max(...p.size)), size: Shot['size'] = [Math.round(p.size[0] * k), Math.round(p.size[1] * k)];
  const m = cameraMatrix(p.pose), t = [p.pose[3], p.pose[4], -p.pose[5]];
  const matrix = [...m.flatMap((r, k) => [...r, t[k]! - r[0] * PIVOT[0] - r[1] * PIVOT[1] - r[2] * PIVOT[2]]), 0, 0, 0, 1];
  const shot: Shot = { matrix, fov: (2 * Math.atan(p.size[1] / 2 / p.focal) * 180) / Math.PI, size, steer: (p.steer * Math.PI) / 180, axis, origin: [shape.reach, shape.bb + shape.stack, 0] };
  const jpg = await page.evaluate(({ shot, file }) => {
    const a = globalThis.__zdjecia![file]!, b = window.__zdjecie!(shot);
    const [w, h] = shot.size, c = document.createElement('canvas'); c.width = w * 3; c.height = h;
    const g = c.getContext('2d')!; g.fillStyle = '#b9bfc3'; g.fillRect(0, 0, c.width, h);
    g.drawImage(a, 0, 0, w, h); g.drawImage(a, w, 0, w, h); g.globalAlpha = 0.6; g.drawImage(b, w, 0); g.globalAlpha = 1; g.drawImage(b, w * 2, 0);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1]!;
  }, { shot, file: p.plik });
  await writeFile(join(out, `porownanie-${String(i + 1).padStart(2, '0')}.jpg`), Buffer.from(jpg, 'base64'));
}

await page.setViewportSize({ width: 1600, height: 900 });
await page.addStyleTag({ content: 'body{display:block!important}header,aside{display:none!important}#scena{height:100vh}' });
for (const name of ['skos', 'lewa', 'prawa', 'przod']) {
  await page.evaluate((n) => window.__widok!(n), name);
  await page.screenshot({ path: join(out, `render-${name}.png`) });
}
await browser.close();

const report = { id: data.id, wymiary: Object.fromEntries(wymiary), blad_px: Number(result.rms.toFixed(2)), ogniskowa_px: Math.round(result.focal), blad_na_zdjeciu: Object.fromEntries(result.perPhoto.map((p) => [p.plik, Number(p.rms.toFixed(1))])), najgorsze_punkty: result.worst.map((w) => `${w.photo} ${w.name}: ${w.px.toFixed(1)} px`), zblizenia: Object.fromEntries(closeUps.map((c) => [c.plik, `${c.rms.toFixed(1)} px (${c.errors.map((e) => e.toFixed(0)).join(', ')}), ogniskowa ${Math.round(c.focal)} px`])), rower: shape, rama: traced };
await writeFile(join(out, 'raport.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
