const money = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' });
const number = new Intl.NumberFormat('pl-PL');
/** 2026-08-15 lub znacznik czasu na 15.08.2026. Daty kalendarzowej nie przesuwa strefa czasowa. */
export const formatDate = (v: string | null | undefined) => {
  if (!v) return 'Brak danych';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split('-').reverse().join('.');
  return new Date(v).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
const day = (options: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat('pl-PL', { ...options, timeZone: 'UTC' }); return (v: string) => f.format(new Date(`${v}T00:00:00Z`)); };
/** „wt., 29.12" oraz „wtorek, 29 grudnia". */
export const formatDay = day({ weekday: 'short', day: '2-digit', month: '2-digit' });
export const formatLongDay = day({ weekday: 'long', day: 'numeric', month: 'long' });
export const formatMonth = day({ month: 'long', year: 'numeric' });
export const formatMoney = (grosze: number | null) => (grosze === null ? 'Nie podano' : grosze === 0 ? 'Bez opłaty' : money.format(grosze / 100));
export const formatKm = (km: number | null | undefined) => (km === null || km === undefined ? 'Brak danych' : `${number.format(km)} km`);
export function localToday(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export function plural(n: number, one: string, few: string, many: string) {
  if (n === 1) return `${n} ${one}`;
  const d = n % 10, h = n % 100;
  return `${n} ${d >= 2 && d <= 4 && !(h >= 12 && h <= 14) ? few : many}`;
}
/** „249,00" lub „249.5" na grosze. Pusty tekst to null, a błędny undefined. */
export function parseMoney(text: string): number | null | undefined {
  const t = text.replace(/[\s\u00a0]|zł|PLN/gi, '').replace(',', '.');
  if (!t) return null;
  return /^\d{1,6}(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : undefined;
}

const short = (v: number) => (v / 100).toFixed(2).replace(/\.00$/, '').replace('.', ',');
/** Cena albo widełki. Bez ceny usługę wyceniamy po oględzinach. */
export const formatPrice = (p: { price: number | null; priceTo: number | null }) => (p.price === null ? 'do wyceny' : p.priceTo === null ? `${short(p.price)} zł` : `${short(p.price)}–${short(p.priceTo)} zł`);
