/** Liczby do zakładki „Pulpit". Wszystko wynika z danych, które serwis i tak zapisuje, oraz z wejść klientów. */
import { z } from 'zod';
import { id, isoDate, timestamp, type AuditRecord, type Bicycle, type ServiceHistoryEntry, type User } from './entities';
import { getRegistryEntry } from './registry';
import { estimateTotal, type Estimate } from './shop';
import { shopDay, weekday, type Appointment, type ServiceCard } from './workshop';

/** Otwarcie aplikacji przez klienta. Serwis nie zapisuje, co klient oglądał. */
export const visitSchema = z.object({ id, userId: id, at: timestamp });
export type Visit = z.infer<typeof visitSchema>;
/** Powroty w ciągu pół godziny to nadal to samo wejście. */
export const VISIT_GAP_MS = 30 * 60_000;

const count = z.number().int().min(0);
export const rankSchema = z.object({ key: z.string(), count });
export type Rank = z.infer<typeof rankSchema>;
export const summarySchema = z.object({
  newClients: count, newBikes: count,
  /** Zarejestrowane serwisy: zapisy w kalendarzu i rowery przyjęte od ręki, bez zapisu. */
  registered: count, bookings: count, walkIns: count,
  /** Podział zapisów z kalendarza. */
  byClient: count, guests: count, cancelled: count,
  received: count,
  /** Karty oznaczone jako gotowe albo wydane. */
  completed: count,
  /** Klienci z wykonanym serwisem w okresie i ci z nich, którzy mieli już wcześniejszy. */
  served: count, returning: count,
  /** Średnio dni od przyjęcia roweru do końca naprawy. */
  repairDays: z.number().min(0).nullable(),
  /** Kwoty w groszach. Kosztorysy utworzone w okresie, także szkice i odrzucone, oraz część z nich przyjęta przez klientów. */
  quotes: count, quotesValue: count, quotesAccepted: count,
  /** Wartość wykonanych serwisów. `unpriced` to serwisy bez żadnej zapisanej ceny. */
  completedValue: count, unpriced: count,
  /** Suma zrealizowanych kosztorysów w groszach. */
  estimatesDone: count, estimatesValue: count, estimatesDecided: count, estimatesAccepted: count,
  entries: count,
  /** Null oznacza okres sprzed pomiaru, a nie brak wejść. */
  visits: count.nullable(), visitors: count.nullable(),
  services: z.array(rankSchema), parts: z.array(rankSchema), weekdays: z.array(count).length(7),
});
export type Summary = z.infer<typeof summarySchema>;
export const periodSummarySchema = summarySchema.extend({ period: z.string().regex(/^\d{4}(-\d{2})?$/) });
export type PeriodSummary = z.infer<typeof periodSummarySchema>;
export const statsSchema = z.object({
  /** Stan na teraz. `inShop` to rowery z otwartą kartą. */
  clients: count, bikes: count, inShop: count, clientsActive: count,
  /** Konta i rowery bez zapisanej daty założenia. Są w sumach, ale w żadnym miesiącu. */
  undated: count,
  bikeTypes: z.array(rankSchema), brands: z.array(rankSchema),
  visitsSince: isoDate.nullable(),
  total: summarySchema,
  /** Od pierwszego zdarzenia do dziś, bez luk. */
  months: z.array(periodSummarySchema), years: z.array(periodSummarySchema),
});
export type Stats = z.infer<typeof statsSchema>;

export interface StatsSource {
  today: string;
  users: readonly User[]; bicycles: readonly Bicycle[]; audit: readonly AuditRecord[]; appointments: readonly Appointment[]; cards: readonly ServiceCard[];
  estimates: readonly Estimate[]; visits: readonly Visit[];
  /** Tylko obowiązujące wersje wpisów. */
  history: readonly ServiceHistoryEntry[];
}

const TOP = 6;
export function rank(labels: readonly string[], limit = TOP): Rank[] {
  const n = new Map<string, number>();
  for (const l of labels) n.set(l, (n.get(l) ?? 0) + 1);
  return [...n].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, 'pl')).slice(0, limit);
}

/**
 * Cena wykonanego serwisu. Najpierw kosztorysy tej naprawy, a gdy ich nie ma, ceny usług z wizyty albo koszty wpisów z tej karty.
 * Źródeł nie sumujemy, bo opisują tę samą pracę. Jeden kosztorys należy tylko do jednej karty. Null oznacza brak ceny.
 */
export function cardPrices(s: Pick<StatsSource, 'cards' | 'appointments' | 'estimates' | 'history'>): Map<string, number | null> {
  const visits = new Map(s.appointments.map((a) => [a.id, a])), used = new Set(s.appointments.flatMap((a) => a.estimateId ?? [])), out = new Map<string, number | null>();
  const finished = s.cards.flatMap((c) => { const at = c.readyAt ?? c.releasedAt; return at ? [{ c, at }] : []; }).sort((a, b) => a.at.localeCompare(b.at));
  for (const { c, at } of finished) {
    const visit = visits.get(c.appointmentId ?? ''), on = dayOf(at);
    const own = s.estimates.filter((e) => (e.id === visit?.estimateId ? e.status !== 'REJECTED'
      : e.bicycleId === c.bicycleId && !used.has(e.id) && (e.status === 'ACCEPTED' || e.status === 'COMPLETED') && dayOf(e.createdAt) <= on && (!e.completedAt || dayOf(e.completedAt) >= c.receivedOn)));
    for (const e of own) used.add(e.id);
    const steps = visit?.steps?.flatMap((x) => x.price ?? []) ?? [], costs = s.history.filter((h) => h.serviceOrderId === c.serviceOrderId).flatMap((h) => h.cost ?? []);
    const prices = own.length ? own.map(estimateTotal) : steps.length ? steps : costs;
    out.set(c.id, prices.length ? prices.reduce((a, b) => a + b, 0) : null);
  }
  return out;
}

const dayOf = (at: string) => shopDay(new Date(at));
export const monthsBetween = (from: string, to: string) => {
  const out: string[] = [];
  for (let [y, m] = from.split('-').map(Number) as [number, number]; ; m === 12 ? (y++, m = 1) : m++) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > to) return out;
    out.push(key);
  }
};

export function computeStats(s: StatsSource): Stats {
  const accounts = s.users.filter((u) => u.role === 'client'), clientIds = new Set(accounts.map((u) => u.id));
  const owner = new Map(s.bicycles.map((b) => [b.id, b.customerId]));
  // Rower i konto klienta powstają w jednym zapisie, więc konto ma datę pierwszego roweru.
  const bikeDay = new Map<string, string>(), clientDay = new Map<string, string>();
  for (const a of s.audit) if (a.action === 'bicycle.create' && owner.has(a.entityId)) bikeDay.set(a.entityId, dayOf(a.at));
  for (const [bikeId, day] of bikeDay) { const c = owner.get(bikeId)!; if (day < (clientDay.get(c) ?? '9')) clientDay.set(c, day); }
  const clientDays = accounts.map((u) => clientDay.get(u.customerId ?? '')), bikeDays = s.bicycles.map((b) => bikeDay.get(b.id));

  const bookings = s.appointments.map((a) => ({ a, on: dayOf(a.createdAt) }));
  const walkIns = s.cards.filter((c) => !c.appointmentId);
  const prices = cardPrices(s);
  const done = s.cards.flatMap((c) => { const at = c.readyAt ?? c.releasedAt; return at ? [{ on: dayOf(at), price: prices.get(c.id) ?? null, from: c.receivedOn, client: owner.get(c.bicycleId) ?? c.bicycleId }] : []; });
  const firstDone = new Map<string, string>();
  for (const d of done) if (d.on < (firstDone.get(d.client) ?? '9')) firstDone.set(d.client, d.on);
  const finished = s.estimates.flatMap((e) => (e.completedAt ? [{ on: dayOf(e.completedAt), value: estimateTotal(e) }] : []));
  const quotes = s.estimates.map((e) => ({ on: dayOf(e.createdAt), value: estimateTotal(e), accepted: e.status === 'ACCEPTED' || e.status === 'COMPLETED' }));
  const decided = s.estimates.flatMap((e) => (e.decidedAt ? [{ on: dayOf(e.decidedAt), accepted: e.status !== 'REJECTED' }] : []));
  const visits = s.visits.map((v) => ({ on: dayOf(v.at), userId: v.userId }));
  const work = s.history.filter((h) => h.serviceType !== 'STATUS_CHANGE');
  const visitsSince = visits.reduce<string | null>((m, v) => (m === null || v.on < m ? v.on : m), null);

  /** Pusty okres oznacza całą historię. */
  const summary = (period: string): Summary => {
    const within = (day: string | undefined) => day !== undefined && day.startsWith(period);
    const booked = bookings.filter((b) => within(b.on)).map((b) => b.a), direct = walkIns.filter((c) => within(c.receivedOn)).length;
    const ready = done.filter((d) => within(d.on)), served = new Map<string, number>();
    for (const d of ready) served.set(d.client, (served.get(d.client) ?? 0) + 1);
    const values = finished.filter((e) => within(e.on)), answers = decided.filter((e) => within(e.on)), seen = visits.filter((v) => within(v.on));
    const measured = visitsSince !== null && visitsSince.slice(0, period.length) <= period;
    const made = quotes.filter((q) => within(q.on)), total = (rows: { value: number }[]) => rows.reduce((a, r) => a + r.value, 0);
    const days = ready.map((d) => Math.max(0, (Date.parse(d.on) - Date.parse(d.from)) / 86_400_000));
    const weekdays = Array.from({ length: 7 }, () => 0);
    for (const a of booked) if (a.status !== 'CANCELLED') weekdays[weekday(a.day)]!++;
    const entries = work.filter((h) => within(h.serviceDate));
    return {
      newClients: clientDays.filter(within).length, newBikes: bikeDays.filter(within).length,
      registered: booked.length + direct, bookings: booked.length, walkIns: direct,
      byClient: booked.filter((a) => clientIds.has(a.createdById)).length, guests: booked.filter((a) => !a.bicycleId).length, cancelled: booked.filter((a) => a.status === 'CANCELLED').length,
      received: s.cards.filter((c) => within(c.receivedOn)).length, completed: ready.length,
      served: served.size, returning: [...served].filter(([c, n]) => n > 1 || !within(firstDone.get(c))).length,
      repairDays: days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null,
      quotes: made.length, quotesValue: total(made), quotesAccepted: total(made.filter((q) => q.accepted)),
      completedValue: ready.reduce((a, d) => a + (d.price ?? 0), 0), unpriced: ready.filter((d) => d.price === null).length,
      estimatesDone: values.length, estimatesValue: total(values), estimatesDecided: answers.length, estimatesAccepted: answers.filter((e) => e.accepted).length,
      entries: entries.length,
      visits: measured ? seen.length : null, visitors: measured ? new Set(seen.map((v) => v.userId)).size : null,
      // Jedna wizyta może obejmować kilka usług. Kroki bez ceny to praca warsztatu, a nie usługa.
      services: rank(booked.flatMap((a) => { const priced = a.steps?.filter((x) => x.price !== null).map((x) => x.text) ?? []; return priced.length ? [...new Set(priced)] : [a.service]; })),
      parts: rank(entries.filter((h) => h.serviceType === 'REPLACEMENT').map((h) => getRegistryEntry(h.componentId)?.displayName ?? h.componentId)),
      weekdays,
    };
  };

  const current = s.today.slice(0, 7);
  const first = [...clientDays, ...bikeDays, ...bookings.map((b) => b.on), ...s.cards.map((c) => c.receivedOn), ...finished.map((e) => e.on), ...quotes.map((q) => q.on), ...visits.map((v) => v.on)]
    .reduce<string>((m, d) => (d && d < m ? d : m), s.today).slice(0, 7);
  const months = monthsBetween(first, current), years = [...new Set(months.map((m) => m.slice(0, 4)))];
  const yearAgo = `${Number(s.today.slice(0, 4)) - 1}${s.today.slice(4)}`;
  return {
    clients: accounts.length, bikes: s.bicycles.length, inShop: s.cards.filter((c) => c.status !== 'RELEASED').length,
    clientsActive: new Set([...s.cards.filter((c) => c.receivedOn > yearAgo).map((c) => owner.get(c.bicycleId)), ...bookings.filter((b) => b.on > yearAgo && b.a.bicycleId && b.a.status !== 'CANCELLED').map((b) => owner.get(b.a.bicycleId!))].filter(Boolean)).size,
    undated: [...clientDays, ...bikeDays].filter((d) => !d).length,
    bikeTypes: rank(s.bicycles.map((b) => b.type), 7), brands: rank(s.bicycles.map((b) => b.brand)),
    visitsSince, total: summary(''),
    months: months.map((period) => ({ period, ...summary(period) })), years: years.map((period) => ({ period, ...summary(period) })),
  };
}
