import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { BRAND } from '../domain/brand';
import { STATUS_STYLES } from '../domain/status';
import { memoryStore, serviceOn, TECH, entry } from '../test/fixtures';
import { formatDate, formatMoney, parseMoney, plural } from './format';
import { buildEntryPdf, buildServiceBookPdf } from './pdf';

const font = async (f: string) => new Uint8Array(await readFile(new URL(`../assets/${f}`, import.meta.url))).buffer;
const fonts = async () => ({ regular: await font('InstrumentSans_400Regular.ttf'), bold: await font('InstrumentSans_600SemiBold.ttf') });

describe('dokumenty PDF', () => {
  it('książka serwisowa ma wszystkie wpisy, także z polskimi znakami i emoji', async () => {
    const s = serviceOn(await memoryStore());
    await s.createComponentServiceEntry(TECH, entry({ description: `Zażółć gęślą jaźń 🚲 ${'bardzodlugieslowobezspacji'.repeat(12)}\nDruga linia.` }));
    const blob = await buildServiceBookPdf(await s.getServiceBook(TECH, 'bic_mtb'), true, await fonts());
    const doc = await PDFDocument.load(await blob.arrayBuffer());
    expect(doc.getPageCount()).toBeGreaterThan(2);
    expect(doc.getTitle()).toContain('Trail 29');
  });
  it('protokół działa dla wpisu z brakami', async () => {
    const s = serviceOn(await memoryStore());
    const [o] = await s.listBicycles(TECH);
    const book = await s.getServiceBook(TECH, o!.bicycle.id);
    expect((await buildEntryPdf(o!, { ...book.entries[0]!, cost: null, order: null }, await fonts())).size).toBeGreaterThan(1000);
  });
});

describe('formaty', () => {
  it('kwoty, daty i liczba mnoga', () => {
    expect([parseMoney('249,00'), parseMoney('1 200.5 zł'), parseMoney(''), parseMoney('abc'), parseMoney('-5')]).toEqual([24900, 120050, null, undefined, undefined]);
    expect(formatDate('2026-08-15')).toBe('15.08.2026');
    expect(formatMoney(0)).toBe('Bez opłaty');
    expect([1, 2, 5, 12, 22].map((n) => plural(n, 'wpis', 'wpisy', 'wpisów'))).toEqual(['1 wpis', '2 wpisy', '5 wpisów', '12 wpisów', '22 wpisy']);
  });
});

describe('kolory marki', () => {
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const luminance = (hex: string) => channels(hex).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
  const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

  it('zmienne CSS i kolory w kodzie mają te same wartości', async () => {
    const root = (await readFile('src/ui/styles.css', 'utf8')).split('color-scheme')[0]!;
    const names = { accent: 'accent', accentHover: 'accent-hover', onAccent: 'on-accent', bg: 'bg', surface: 'surface', cover: 'cover', coverGlow: 'cover-glow', coverText: 'cover-text' } as const;
    for (const [key, name] of Object.entries(names)) expect(root, name).toContain(`--${name}: ${BRAND[key as keyof typeof names]};`);
    expect((await readFile('index.html', 'utf8')).toLowerCase()).toContain(`name="theme-color" content="${BRAND.bg}"`);
  });
  it('tekst jest czytelny na kolorach marki', () => {
    for (const [a, b] of [[BRAND.accent, BRAND.bg], [BRAND.accent, BRAND.surface], [BRAND.onAccent, BRAND.accent], [BRAND.onAccent, BRAND.accentHover], [BRAND.coverText, BRAND.cover], [BRAND.coverText, BRAND.coverGlow], [BRAND.print, '#ffffff']] as const) expect(contrast(a, b), `${a} na ${b}`).toBeGreaterThanOrEqual(4.5);
  });
  it('akcent marki nie jest tym samym kolorem co status części', () => {
    for (const s of Object.values(STATUS_STYLES)) expect(s.color).not.toBe(BRAND.accent);
  });
});
