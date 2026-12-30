/**
 * Mini demo do zakładki „Realizacje”: jeden plik HTML bez serwera, bazy i pobierania czegokolwiek z sieci.
 * Bierze ekrany prawdziwej aplikacji z `src`, a przy budowaniu podmienia tylko to, co w publicznym demo nie powinno być widoczne.
 */
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p: string) => readFileSync(root + p);
const MODELS = ['mountain-bike', 'ebike'];
const PHOTOS = ['front_tire-before', 'front_tire-after', 'chain-before', 'chain-after', 'front_brake_pads-before', 'front_brake_pads-after', 'cassette-before', 'rear_derailleur-before'];

/** Każda podmiana musi trafić. Zmiana w aplikacji zatrzyma budowanie, zamiast po cichu odsłonić dane. */
const EDITS: [file: string, from: RegExp, to: string][] = [
  // Zmyślone imiona zamiast prawdziwych pracowników.
  ['/src/domain/workshop.ts', /'rafal'/g, "'tomek'"], ['/src/domain/workshop.ts', /'rafik'/g, "'kuba'"],
  ['/src/domain/workshop.ts', /'Rafał'/g, "'Tomek'"], ['/src/domain/workshop.ts', /'Rafik'/g, "'Kuba'"],
  ['/src/ui/styles.css', /rafal/g, 'tomek'], ['/src/ui/styles.css', /rafik/g, 'kuba'],
  ['/src/data/demo.ts', /'rafal'/g, "'tomek'"], ['/src/data/demo.ts', /'rafik'/g, "'kuba'"],
  // Prawdziwe dane kontaktowe, usługi i cennik nie trafiają do pliku nawet w kodzie.
  ['/src/domain/shop.ts', /const PRICES:[\s\S]*?\n\];/, 'const PRICES: readonly (readonly [string, number, number?])[] = [];'],
  ['/src/domain/shop.ts', /export const DEFAULT_SETTINGS: ShopSettings = \{\n  info: \{[\s\S]*?\n  \},\n/, "export const DEFAULT_SETTINGS: ShopSettings = {\n  info: { name: 'Alchimowicz BIKE', about: '', phone: '', email: '', address: '', hours: '', website: '', brands: [], ebikeSystems: [], services: [] },\n"],
  // Zakładki „Klienci” w demo nie ma.
  ['/src/app/pages/Calendar.tsx', /\{a\.bicycleId && <button[^\n]*open\('clients'[^\n]*<\/button>\}/, ''],
  // Daty historii przesuwają się razem z kalendarzem, żeby demo nie wyglądało na porzucone.
  ['/src/data/demo.ts', /'Rower bez modelu 3D'/, "'Retro 26'"],
  ['/src/data/demo.ts', /'(Przegląd) (wiosenny|jesienny)'/g, "'$1 okresowy'"],
  ['/src/data/demo.ts', /'(20\d\d-\d\d-\d\d[^']*)'/g, "globalThis.__d('$1')"],
  ['/src/app/demoPhotos.ts', /'(20\d\d-\d\d-\d\d)'/g, "globalThis.__d('$1')"],
];

function edits(): Plugin {
  const hit = new Set<number>();
  return {
    name: 'mini-demo-edits', enforce: 'pre',
    transform(code, id) {
      let out = code;
      EDITS.forEach(([file, from, to], i) => { if (id.split('?')[0]!.endsWith(file)) { const next = out.replace(from, to); if (next !== out) hit.add(i); out = next; } });
      return out === code ? null : { code: out, map: null };
    },
    buildEnd(error) { const missed = EDITS.filter((_, i) => !hit.has(i)); if (!error && missed.length) throw new Error(`Podmiana nie trafiła: ${missed.map(([f, r]) => `${f} ${r}`).join('; ')}`); },
  };
}

/** Modele i zdjęcia jako część kodu. GLB jest spakowany, bo base64 powiększa go o jedną trzecią. */
function assets(): Plugin {
  const name = 'virtual:mini-demo-assets';
  return {
    name: 'mini-demo-assets', resolveId: (id) => (id === name ? `\0${name}` : null),
    load(id) {
      if (id !== `\0${name}`) return null;
      const models = Object.fromEntries(MODELS.map((m) => {
        const dir = `public/models/bicycles/${m}/`;
        return [m, { manifest: read(`${dir}manifest.json`).toString(), schematic: read(`${dir}schematic.json`).toString(), glb: gzipSync(read(`${dir}model.glb`), { level: 9 }).toString('base64') }];
      }));
      const photos = Object.fromEntries(PHOTOS.flatMap((p) => [p, `${p}-s`]).map((p) => [`./demo/photos/${p}.webp`, `data:image/webp;base64,${read(`public/demo/photos/${p}.webp`).toString('base64')}`]));
      return `export const models = ${JSON.stringify(models)};\nexport const photos = ${JSON.stringify(photos)};`;
    },
  };
}

/** Skrypt i style trafiają do środka HTML, więc plik działa także we wstawionej ramce (srcdoc). */
function singleFile(): Plugin {
  return {
    name: 'mini-demo-single-file', enforce: 'post',
    // Po wewnętrznym kroku Vite, który uzupełnia znaczniki importów dynamicznych.
    generateBundle: { order: 'post', handler(_, bundle) {
      const html = Object.values(bundle).find((f) => f.fileName.endsWith('.html'));
      if (html?.type !== 'asset') throw new Error('Brak HTML');
      let text = String(html.source);
      for (const [key, f] of Object.entries(bundle)) {
        if (f === html) continue;
        if (f.type === 'chunk') text = text.replace(/<script type="module"[^>]*src="[^"]*"[^>]*><\/script>/, '').replace('</body>', () => `<script type="module">${f.code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')}</script></body>`);
        else if (key.endsWith('.css')) text = text.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${String(f.source)}</style>`);
        else throw new Error(`Plik poza HTML: ${key}`);
        delete bundle[key];
      }
      if (text.includes('__VITE_')) throw new Error('W pliku został nieuzupełniony znacznik Vite');
      html.fileName = 'index.html'; html.source = text;
    } },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)), base: './', publicDir: false,
  plugins: [edits(), assets(), react(), singleFile()],
  resolve: { dedupe: ['three', 'react'] },
  build: { target: 'es2022', outDir: '../dist-mini-demo', emptyOutDir: true, assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false, chunkSizeWarningLimit: 1e5, rolldownOptions: { output: { codeSplitting: false } } },
});
