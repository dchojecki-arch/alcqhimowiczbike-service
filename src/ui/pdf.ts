import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import regularUrl from '../assets/InstrumentSans_400Regular.ttf?url';
import boldUrl from '../assets/InstrumentSans_600SemiBold.ttf?url';
import { BRAND } from '../domain/brand';
import { BICYCLE_TYPE_LABELS, SERVICE_TYPE_LABELS, type BicycleOverview, type HistoryItem, type ServiceBook } from '../domain/entities';
import { estimateTotal, type EstimateItem, type PassportDocument, type ShopInfo } from '../domain/shop';
import type { AppointmentView } from '../domain/workshop';
import { requireRegistryEntry } from '../domain/registry';
import { LOGO_NAME, LOGO_PATHS, LOGO_SIZE } from './logoPaths';
import { STATUS_STYLES } from '../domain/status';
import { formatDate, formatKm, formatMoney } from './format';

const INK = rgb(0.07, 0.09, 0.12), MUTED = rgb(0.36, 0.4, 0.46), LINE = rgb(0.83, 0.86, 0.89);
const ink = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); return rgb(r!, g!, b!); };
const BRAND_INK = ink(BRAND.print);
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
  logo(width = 104) {
    const scale = width / LOGO_SIZE.width;
    for (const p of LOGO_PATHS) this.page.drawSvgPath(p.d, { x: M, y: this.y, scale, color: ink(p.fill), borderWidth: 0 });
    this.y -= LOGO_SIZE.height * scale + 18;
  }
  rule(space = 8) { this.ensure(space * 2); this.y -= space; this.page.drawLine({ start: { x: M, y: this.y }, end: { x: W - M, y: this.y }, thickness: 0.7, color: LINE }); this.y -= space * 0.6; }
  heading(t: string) { this.ensure(60); this.y -= 12; this.text(t, { size: 14, bold: true, gap: 6, color: BRAND_INK }); }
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
  doc.setTitle(title); doc.setLanguage('pl-PL'); doc.setCreator(LOGO_NAME);
  const w = new Writer(doc, await doc.embedFont(f.regular, { subset: true }), await doc.embedFont(f.bold, { subset: true }));
  w.logo();
  return w;
}

const DEMO = 'Dane demonstracyjne';
export async function buildServiceBookPdf(book: ServiceBook, demo = false, fonts?: PdfFonts): Promise<Blob> {
  const b = book.bicycle;
  const w = await create(`Książka serwisowa: ${b.brand} ${b.model}`, fonts);
  if (demo) w.text(DEMO, { color: BRAND_INK, bold: true });
  w.text('Książka serwisowa', { size: 24, bold: true, gap: 2 });
  w.text(`${b.brand} ${b.model}`, { size: 14, gap: 12 });
  w.facts([['Właściciel', book.customerName], ['Typ', BICYCLE_TYPE_LABELS[b.type]], ['Rok', b.year ? String(b.year) : 'Brak danych'], ['Numer seryjny', b.serialNumber ?? 'Brak danych'], ['Numer ramy', b.frameNumber ?? 'Brak danych'], ['Przebieg', formatKm(b.mileage)], ['Data wydruku', formatDate(book.generatedAt)]]);

  w.heading('Stan części');
  const known = book.components.filter((c) => c.component.status !== 'UNKNOWN');
  if (known.length) w.facts(known.map((c): [string, string] => [requireRegistryEntry(c.component.componentRegistryId).displayName, STATUS_STYLES[c.component.status].label]));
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
  return w.save(`${LOGO_NAME}${demo ? `. ${DEMO}` : ''}`);
}

function entry(w: Writer, e: HistoryItem) {
  w.rule(6);
  w.keep(150);
  w.text(`${formatDate(e.serviceDate)}  ${requireRegistryEntry(e.componentId).displayName}`, { size: 11, bold: true, gap: 1 });
  w.text(`${SERVICE_TYPE_LABELS[e.serviceType]}. ${e.description}`, { gap: 4 });
  w.facts([
    ['Status przed', STATUS_STYLES[e.statusBefore].label], ['Status po', STATUS_STYLES[e.statusAfter].label], ['Przebieg', formatKm(e.mileage)], ['Serwisant', e.technicianName], ['Koszt', formatMoney(e.cost)],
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
  return w.save(LOGO_NAME);
}

/** Kosztorys z wizyty. Działa też dla osoby bez konta. */
export async function buildVisitEstimatePdf(a: AppointmentView, items: EstimateItem[], shop: ShopInfo, demo = false, fonts?: PdfFonts): Promise<Blob> {
  const w = await create('Kosztorys', fonts);
  if (demo) w.text(DEMO, { color: BRAND_INK, bold: true });
  w.text(a.estimate ? `Kosztorys ${a.estimate.number}` : 'Kosztorys', { size: 24, bold: true, gap: 10 });
  w.facts([['Serwis', [shop.name, shop.address, shop.phone].filter(Boolean).join(', ')], ['Klient', a.customerName], ...(a.guest && !a.guest.bike ? [] : [['Rower', a.bikeLabel] as [string, string]]), ['Wizyta', `${formatDate(a.day)}, ${a.hour}`]]);
  w.heading('Usługi');
  for (const i of items) { w.keep(34); w.text(i.name, { gap: 0 }); w.text(formatMoney(i.quantity * i.unitPrice), { bold: true, gap: 6 }); }
  w.rule();
  w.text(`Razem: ${formatMoney(items.reduce((s, i) => s + i.quantity * i.unitPrice, 0))}`, { size: 14, bold: true });
  return w.save(`${shop.name || LOGO_NAME}${demo ? `. ${DEMO}` : ''}`);
}

/** Płatny paszport roweru. Dane w `PassportDocument` nie zawierają właściciela ani numeru do logowania, a ceny są tylko w kosztorysach. */
export async function buildPassportPdf(p: PassportDocument, demo = false, fonts?: PdfFonts): Promise<Blob> {
  const b = p.bicycle, name = (id: string) => requireRegistryEntry(id).displayName;
  const w = await create(`Cyfrowy paszport roweru: ${b.brand} ${b.model}`, fonts);
  if (demo) w.text(DEMO, { color: BRAND_INK, bold: true });
  w.text('Cyfrowy paszport roweru', { size: 26, bold: true, gap: 2 });
  w.text(`${b.brand} ${b.model}`, { size: 15, gap: 12 });
  w.facts([['Typ', BICYCLE_TYPE_LABELS[b.type]], ['Rok', b.year ? String(b.year) : 'Brak danych'], ['Numer seryjny', b.serialNumber ?? 'Brak danych'], ['Numer ramy', b.frameNumber ?? 'Brak danych'], ['Przebieg', formatKm(b.mileage)], ['Wpisy serwisowe', String(p.entries.length)], ['Kosztorysy', String(p.estimates.length)], ...(p.shopName ? [['Prowadzi serwis', p.shopName] as [string, string]] : []), ['Stan na dzień', formatDate(p.generatedAt)]]);

  w.heading('Gwarancja i przeglądy');
  if (!p.warranties.length) w.text('Brak zapisanej gwarancji.');
  for (const g of p.warranties) {
    w.keep(70);
    w.text([g.title, g.provider].filter(Boolean).join(', '), { size: 11, bold: true, gap: 1 });
    w.text(`${formatDate(g.startsAt)} do ${formatDate(g.endsAt)}. ${g.endsAt < p.generatedAt.slice(0, 10) ? 'Wygasła' : 'Aktywna'}.`, { gap: 2 });
    if (g.terms) w.text(g.terms, { size: 9, color: MUTED, gap: 5 });
    w.facts(g.inspections.map((i): [string, string] => [i.name, i.doneAt ? `Wykonany ${formatDate(i.doneAt)}, ${formatKm(i.doneMileage)}${i.note ? `. ${i.note}` : ''}` : `Termin ${formatDate(i.dueDate)}${i.dueMileage !== null ? ` lub ${formatKm(i.dueMileage)}` : ''}`]));
  }

  w.heading('Stan części');
  if (p.components.length) w.facts(p.components.map((c): [string, string] => [name(c.componentId), [c.status !== 'UNKNOWN' && STATUS_STYLES[c.status].label, [c.manufacturer, c.model].filter(Boolean).join(' ')].filter(Boolean).join(', ')]));
  else w.text('Brak zapisanych danych.');

  if (p.recommendations.length) { w.heading('Zalecenia'); w.facts(p.recommendations.map((r): [string, string] => [name(r.componentId), `${r.recommendation}${r.dueDate ? ` Termin: ${formatDate(r.dueDate)}.` : ''}`])); }

  w.heading('Kosztorysy');
  if (!p.estimates.length) w.text('Brak zaakceptowanych kosztorysów.');
  for (const e of p.estimates) {
    w.rule(5); w.keep(90);
    w.text(`${e.number}, ${formatMoney(estimateTotal(e))}`, { size: 11, bold: true, gap: 1 });
    w.text(`Zaakceptowany ${formatDate(e.acceptedOn)}. ${e.completedAt ? `Naprawa zakończona ${formatDate(e.completedAt)}` : 'Naprawa w toku'}.`, { size: 9, color: MUTED, gap: 3 });
    w.text(e.diagnosis, { gap: 4 });
    for (const i of e.items) w.text(`${i.name}${i.quantity > 1 ? `, ${i.quantity} szt.` : ''}: ${formatMoney(i.quantity * i.unitPrice)}${i.reason ? `. ${i.reason}` : ''}`, { x: M + 12, gap: 2 });
  }

  w.heading('Wyciąg z historii serwisowej');
  if (!p.entries.length) w.text('Brak wpisów.');
  for (const e of p.entries) {
    w.rule(5); w.keep(56);
    w.text(`${formatDate(e.date)}  ${name(e.componentId)}`, { size: 11, bold: true, gap: 1 });
    w.text(`${SERVICE_TYPE_LABELS[e.serviceType]}. ${e.description}`, { gap: 1 });
    for (const r of e.replacedParts) w.text(`Wymieniona część: ${[r.name, r.manufacturer, r.model, r.catalogNumber].filter(Boolean).join(', ')}`, { gap: 1 });
    w.text(`${formatKm(e.mileage)}. Stan po usłudze: ${STATUS_STYLES[e.statusAfter].label.toLowerCase()}`, { size: 9, color: MUTED, gap: 3 });
  }
  w.rule();
  w.text('Dokument nie zawiera danych właściciela. Przed zakupem porównaj numer ramy z numerem na rowerze.', { size: 9, color: MUTED });
  return w.save(`${p.shopName || LOGO_NAME}${demo ? `. ${DEMO}` : ''}`);
}
