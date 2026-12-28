import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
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
