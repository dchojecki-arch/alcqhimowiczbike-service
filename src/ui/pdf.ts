import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import regularUrl from '../assets/InstrumentSans_400Regular.ttf?url';
import boldUrl from '../assets/InstrumentSans_600SemiBold.ttf?url';
import { BICYCLE_TYPE_LABELS, SERVICE_TYPE_LABELS, type BicycleOverview, type HistoryItem, type ServiceBook } from '../domain/entities';
import { requireRegistryEntry } from '../domain/registry';
import { STATUS_STYLES } from '../domain/status';
import { formatDate, formatKm, formatMoney } from './format';

const INK = rgb(0.07, 0.09, 0.12), MUTED = rgb(0.36, 0.4, 0.46), LINE = rgb(0.83, 0.86, 0.89), BLUE = rgb(0.08, 0.36, 0.62);
const M = 48, W = 595.28, H = 841.89;

/** Prosty skład od góry do dołu z automatycznym łamaniem stron. */
class Writer {
  private page!: PDFPage;
  private y = 0;
  constructor(private doc: PDFDocument, private regular: PDFFont, private bold: PDFFont) { this.newPage(); }
  private newPage() { this.page = this.doc.addPage([W, H]); this.y = H - M; }
  private ensure(h: number) { if (this.y - h < M + 14) this.newPage(); }
  private wrap(text: string, font: PDFFont, size: number, width: number): string[] {
    const out: string[] = [];
    for (const para of text.split(/\r?\n/)) {
      let line = '';
      for (let word of para.split(/\s+/)) {
        // Słowo dłuższe niż wiersz dzielimy, żeby nie wyszło poza stronę.
        while (font.widthOfTextAtSize(word, size) > width) {
          let n = word.length;
          while (n > 1 && font.widthOfTextAtSize(word.slice(0, n), size) > width) n--;
          if (line) { out.push(line); line = ''; }
          out.push(word.slice(0, n));
          word = word.slice(n);
        }
        const next = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) > width) { out.push(line); line = word; } else line = next;
      }
      out.push(line);
    }
    return out;
  }
  text(value: string, { size = 10, bold = false, color = INK, x = M, width = W - M - x, gap = 4 }: { size?: number; bold?: boolean; color?: typeof INK; x?: number; width?: number; gap?: number } = {}) {
    // Font nie ma znaków sterujących ani emoji. Zastępujemy je, żeby jeden znak nie zablokował całego dokumentu.
    const known: Set<number> = new Set(this.regular.getCharacterSet());
    const safe = [...value.replace(/\t/g, ' ')].map((c) => (c === '\n' || known.has(c.codePointAt(0)!) ? c : '?')).join('');
    const font = bold ? this.bold : this.regular;
    for (const line of this.wrap(safe, font, size, width)) {
      this.ensure(size * 1.4);
      this.y -= size * 1.32;
      this.page.drawText(line, { x, y: this.y, size, font, color });
    }
    this.y -= gap;
  }
  rule(space = 8) { this.ensure(space * 2); this.y -= space; this.page.drawLine({ start: { x: M, y: this.y }, end: { x: W - M, y: this.y }, thickness: 0.7, color: LINE }); this.y -= space * 0.6; }
  heading(t: string) { this.ensure(60); this.y -= 12; this.text(t, { size: 14, bold: true, gap: 6 }); }
  keep(h: number) { this.ensure(h); }
  facts(rows: [string, string][]) { for (const [k, v] of rows) { this.ensure(16); const y = this.y; this.text(k, { color: MUTED, width: 130, gap: 0 }); const after = this.y; this.y = y; this.text(v, { x: M + 140, gap: 0 }); this.y = Math.min(this.y, after) - 3; } }
  async save(footer: string) {
    const pages = this.doc.getPages();
    pages.forEach((p, i) => { p.drawText(footer, { x: M, y: 28, size: 8, font: this.regular, color: MUTED }); const n = `${i + 1} z ${pages.length}`; p.drawText(n, { x: W - M - this.regular.widthOfTextAtSize(n, 8), y: 28, size: 8, font: this.regular, color: MUTED }); });
    return new Blob([(await this.doc.save()) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
  }
}

export interface PdfFonts { regular: ArrayBuffer; bold: ArrayBuffer }
async function loadFonts(): Promise<PdfFonts> {
  const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error('Brak fontu'); return r.arrayBuffer(); };
  const [regular, bold] = await Promise.all([get(regularUrl), get(boldUrl)]);
  return { regular, bold };
}
async function create(title: string, fonts?: PdfFonts) {
  const f = fonts ?? (await loadFonts());
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(title); doc.setLanguage('pl-PL'); doc.setCreator('Bike Service OS');
  return new Writer(doc, await doc.embedFont(f.regular, { subset: true }), await doc.embedFont(f.bold, { subset: true }));
}

const DEMO = 'Dane demonstracyjne';
export async function buildServiceBookPdf(book: ServiceBook, demo = false, fonts?: PdfFonts): Promise<Blob> {
  const b = book.bicycle;
  const w = await create(`Książka serwisowa: ${b.brand} ${b.model}`, fonts);
  if (demo) w.text(DEMO, { color: BLUE, bold: true });
  w.text('Książka serwisowa', { size: 24, bold: true, gap: 2 });
  w.text(`${b.brand} ${b.model}`, { size: 14, gap: 12 });
  w.facts([['Właściciel', book.customerName], ['Typ', BICYCLE_TYPE_LABELS[b.type]], ['Rok', b.year ? String(b.year) : 'Brak danych'], ['Numer seryjny', b.serialNumber ?? 'Brak danych'], ['Numer ramy', b.frameNumber ?? 'Brak danych'], ['Przebieg', formatKm(b.mileage)], ['Data wydruku', formatDate(book.generatedAt)]]);

  w.heading('Stan części');
  const known = book.components.filter((c) => c.component.status !== 'UNKNOWN');
  if (known.length) w.facts(known.map((c): [string, string] => [STATUS_STYLES[c.component.status].label, requireRegistryEntry(c.component.componentRegistryId).displayName]));
  else w.text('Brak zapisanych statusów.');

  w.heading('Zalecenia');
  if (!book.recommendations.length) w.text('Brak otwartych zaleceń.');
  for (const r of book.recommendations) { w.keep(34); w.text(r.recommendation, { gap: 0 }); w.text([r.dueDate && `Termin: ${formatDate(r.dueDate)}`, r.dueMileage !== null && `przy ${formatKm(r.dueMileage)}`].filter(Boolean).join(', ') || 'Bez terminu', { size: 9, color: MUTED, gap: 6 }); }

  w.heading('Historia serwisowa');
  if (!book.entries.length) w.text('Brak wpisów.');
  for (const e of book.entries) entry(w, e);
  const total = book.entries.reduce((s, e) => s + (e.cost ?? 0), 0);
  w.rule();
  w.text(`Suma kosztów w historii: ${formatMoney(total)}`, { bold: true });
  return w.save(`Bike Service OS${demo ? `. ${DEMO}` : ''}`);
}

function entry(w: Writer, e: HistoryItem) {
  w.rule(6);
  w.keep(70);
  w.text(`${formatDate(e.serviceDate)}  ${requireRegistryEntry(e.componentId).displayName}`, { size: 11, bold: true, gap: 1 });
  w.text(`${SERVICE_TYPE_LABELS[e.serviceType]}. ${e.description}`, { gap: 4 });
  w.facts([
    ['Status', `${STATUS_STYLES[e.statusBefore].label}, po usłudze: ${STATUS_STYLES[e.statusAfter].label.toLowerCase()}`], ['Przebieg', formatKm(e.mileage)], ['Serwisant', e.technicianName], ['Koszt', formatMoney(e.cost)],
    ...(e.order ? [['Zlecenie', `${e.order.number}, ${e.order.title}`] as [string, string]] : []),
    ...e.replacedParts.map((p): [string, string] => ['Wymieniona część', [p.name, p.manufacturer, p.model, p.catalogNumber].filter(Boolean).join(', ')]),
    ...(e.revision > 1 ? [['Korekta', `Wersja ${e.revision}. Powód: ${e.correctionReason}`] as [string, string]] : []),
  ]);
}

export async function buildEntryPdf(overview: BicycleOverview, e: HistoryItem, fonts?: PdfFonts): Promise<Blob> {
  const w = await create('Protokół serwisowy', fonts);
  w.text('Protokół serwisowy', { size: 22, bold: true, gap: 8 });
  w.facts([['Rower', `${overview.bicycle.brand} ${overview.bicycle.model}`], ['Właściciel', overview.customerName], ['Numer seryjny', overview.bicycle.serialNumber ?? 'Brak danych']]);
  entry(w, e);
  return w.save('Bike Service OS');
}
