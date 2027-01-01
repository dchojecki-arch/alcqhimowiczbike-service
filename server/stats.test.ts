import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { fakeBase44 } from '../base44/fake';
import { emptySnapshot, MemoryStore, type Store } from '../src/backend/store';
import type { ServiceHistoryEntry, User } from '../src/domain/entities';
import type { Estimate } from '../src/domain/shop';
import { cardPrices, computeStats } from '../src/domain/stats';
import { shopDay, type Appointment, type ServiceCard } from '../src/domain/workshop';
import { CLIENT, memoryStore, NOW, serviceOn, TECH } from '../src/test/fixtures';
import { migrationSql, pgliteClient } from './clients';
import { importSnapshot, PostgresStore } from './postgresStore';

const start = () => ({ ...emptySnapshot(), users: [TECH] });
const stores: [string, () => Promise<Store>][] = [
  ['pamięć', async () => new MemoryStore(start())],
  ['Postgres', async () => { const db = await PGlite.create(); await db.exec(await migrationSql()); const s = new PostgresStore(pgliteClient(db)); await importSnapshot(s, start()); return s; }],
  ['Base44', async () => (await fakeBase44(start())).store],
];
const bike = { brand: 'Kross', model: 'Level', type: 'mountain-bike' as const, serialNumber: null, frameNumber: null, year: null, mileage: 0 };
const card = { appointmentId: null, mileage: 10, promisedOn: null, request: '', accessories: '', note: '', tasks: [] };

describe.each(stores)('statystyki: %s', (_name, make) => {
  it('liczą konta, rowery, zapisy, serwisy i wejścia w miesiącach i latach', async () => {
    const store = await make();
    let time = new Date('2026-11-10T10:00:00Z');
    const s = serviceOn(store, () => time);
    const add = async (customerId: string | null, name: string) => {
      await s.createBicycle(TECH, { customerId, customerName: customerId ? '' : name, customerPhone: null, customerEmail: null, ...bike, optionalParts: [] });
      const all = await store.find('bicycles', {});
      return all.find((b) => !known.has(b.id) && known.add(b.id))!;
    };
    const known = new Set<string>();
    const first = await add(null, 'Anna');
    await add(first.customerId, 'Anna');
    const anna = (await store.find('users', { role: 'client' }))[0] as User;
    const old = await s.receiveBicycle(TECH, { bicycleId: first.id, ...card });
    time = new Date('2026-11-13T10:00:00Z');
    await s.setCardStatus(TECH, { id: old.id, status: 'READY' });
    // Wydanie później nie przesuwa dnia wykonania.
    time = new Date('2026-11-20T10:00:00Z');
    await s.setCardStatus(TECH, { id: old.id, status: 'RELEASED' });
    // W Polsce jest już 1 grudnia.
    time = new Date('2026-11-30T23:30:00Z');
    const second = await add(null, 'Piotr');
    const booked = await s.saveAppointment(anna, { id: null, bicycleId: first.id, day: '2026-12-07', hour: '09:00', service: 'Mały serwis', note: '' });
    const guest = await s.saveAppointment(TECH, { id: null, bicycleId: null, guest: { name: 'Pan Marek', phone: null, bike: '' }, day: '2027-01-08', hour: '09:00', service: 'Duży serwis', note: '' });
    await s.cancelAppointment(TECH, { id: guest.id, reason: '' });
    time = new Date('2026-12-07T09:00:00Z');
    const now = await s.receiveBicycle(TECH, { bicycleId: first.id, ...card, appointmentId: booked.id });
    await s.setCardStatus(TECH, { id: now.id, status: 'RELEASED' });
    await s.receiveBicycle(TECH, { bicycleId: second.id, ...card });
    await s.recordVisit(anna);
    time = new Date('2026-12-07T09:29:00Z');
    await s.recordVisit(anna);
    await s.recordVisit(TECH);
    time = new Date('2026-12-07T09:31:00Z');
    await Promise.all([s.recordVisit(anna), s.recordVisit(anna)]);
    time = new Date('2027-01-02T09:00:00Z');

    const r = await s.getStats(TECH);
    expect(r).toMatchObject({ clients: 2, bikes: 3, inShop: 1, clientsActive: 2, undated: 0, visitsSince: '2026-12-07', bikeTypes: [{ key: 'mountain-bike', count: 3 }] });
    expect(r.months.map((m) => m.period)).toEqual(['2026-11', '2026-12', '2027-01']);
    const [nov, dec, jan] = r.months;
    expect(nov).toMatchObject({ newClients: 1, newBikes: 2, registered: 1, bookings: 0, walkIns: 1, completed: 1, repairDays: 3, served: 1, returning: 0, visits: null, visitors: null });
    expect(dec).toMatchObject({ newClients: 1, newBikes: 1, registered: 3, bookings: 2, walkIns: 1, byClient: 1, guests: 1, cancelled: 1, received: 2, completed: 1, repairDays: 0, served: 1, returning: 1, visits: 2, visitors: 1, weekdays: [1, 0, 0, 0, 0, 0, 0] });
    expect(dec!.services.map((x) => x.key).sort()).toEqual(['Duży serwis', 'Mały serwis']);
    expect(jan).toMatchObject({ registered: 0, completed: 0, visits: 0, repairDays: null });
    expect(r.years.map((y) => [y.period, y.registered, y.completed, y.newClients, y.newBikes, y.visits])).toEqual([['2026', 4, 2, 2, 3, 2], ['2027', 0, 0, 0, 0, 0]]);
    expect(r.total).toMatchObject({ registered: 4, completed: 2, served: 1, returning: 1, visits: 2 });
  }, 60_000);
});

it('pusty serwis nie ma liczb ani luk, a klient nie widzi statystyk', async () => {
  const s = serviceOn(new MemoryStore(start()));
  const r = await s.getStats(TECH);
  expect(r).toMatchObject({ clients: 0, bikes: 0, visitsSince: null });
  expect(r.months.map((m) => m.period)).toEqual([shopDay(NOW).slice(0, 7)]);
  expect(r.total.visits).toBeNull();
  await expect(serviceOn(await memoryStore()).getStats(CLIENT)).rejects.toMatchObject({ code: 'FORBIDDEN' });
});

it('miesiące sumują się do roku także w danych demonstracyjnych', async () => {
  const r = await serviceOn(await memoryStore()).getStats(TECH);
  for (const k of ['registered', 'completed', 'newClients', 'newBikes', 'entries', 'estimatesValue', 'quotesValue', 'completedValue'] as const)
    expect(r.months.filter((m) => m.period.startsWith('2026')).reduce((a, m) => a + m[k], 0)).toBe(r.years.find((y) => y.period === '2026')![k]);
  expect(r.undated).toBe(0);
});

describe('kwoty', () => {
  const at = (day: string) => `${day}T10:00:00.000Z`;
  const quote = (id: string, zl: number, patch: Partial<Estimate> = {}): Estimate => ({ id, bicycleId: 'b', number: id, status: 'COMPLETED', diagnosis: '', validUntil: null, revision: 1, serviceOrderId: null, technicianId: 't', technicianName: '', createdAt: at('2026-10-02'), sentAt: null, decidedAt: null, decisionNote: null, completedAt: null,
    items: [{ componentId: null, kind: 'LABOUR', name: 'Praca', reason: '', quantity: 2, unitPrice: zl * 50 }], ...patch });
  const job = (id: string, from: string, to: string | null, patch: Partial<ServiceCard> = {}): ServiceCard => ({ id, bicycleId: 'b', number: id, appointmentId: null, serviceOrderId: `o_${id}`, status: to ? 'READY' : 'RECEIVED', receivedOn: from, promisedOn: null, mileage: 0, request: '', accessories: '', note: '', tasks: [], technicianId: 't', technicianName: '', createdAt: at(from), readyAt: to && at(to), releasedAt: null, ...patch });
  const booking = (id: string, prices: (number | null)[], estimateId: string | null = null): Appointment => ({ id, bicycleId: 'b', guest: null, service: 'Mały serwis', note: '', day: '2026-10-01', hour: '09:00', status: 'ARRIVED', reason: null, createdById: 't', createdAt: at('2026-10-01'), steps: prices.map((zl, i) => ({ id: String(i), text: 'Krok', price: zl === null ? null : zl * 100 })), estimateId, staffNote: null });
  const cost = (order: string, zl: number | null) => ({ serviceOrderId: order, cost: zl === null ? null : zl * 100 }) as ServiceHistoryEntry;
  const price = (s: { cards: ServiceCard[]; appointments?: Appointment[]; estimates?: Estimate[]; history?: ServiceHistoryEntry[] }) => [...cardPrices({ appointments: [], estimates: [], history: [], ...s }).values()].map((x) => x === null ? null : x / 100);

  it('serwis bierze cenę z kosztorysu, potem z wizyty, na końcu z wpisów, i niczego nie liczy dwa razy', () => {
    const card = job('k', '2026-10-01', '2026-10-05', { appointmentId: 'v' }), visit = booking('v', [200, null, 50]), history = [cost('o_k', 70), cost('o_k', null), cost('inne', 999)];
    expect(price({ cards: [card], appointments: [visit], history, estimates: [quote('q', 480)] })).toEqual([480]);
    expect(price({ cards: [card], appointments: [visit], history })).toEqual([250]);
    expect(price({ cards: [card], appointments: [booking('v', [null])], history })).toEqual([70]);
    expect(price({ cards: [card] })).toEqual([null]);
    // Odrzucony, niewykonany i zakończony przed przyjęciem kosztorys nie dotyczą tej naprawy.
    expect(price({ cards: [card], estimates: [quote('a', 1, { status: 'REJECTED' }), quote('b', 1, { status: 'SENT' }), quote('c', 1, { createdAt: at('2026-09-01'), completedAt: at('2026-09-20') }), quote('d', 1, { createdAt: at('2026-10-09') })] })).toEqual([null]);
    expect(price({ cards: [card], appointments: [booking('v', [200], 'q')], estimates: [quote('q', 300, { status: 'DRAFT' })] })).toEqual([300]);
    // Jeden kosztorys trafia do pierwszej z dwóch napraw, a rower w pracy nie ma jeszcze wartości.
    expect(price({ cards: [job('2', '2026-10-06', '2026-10-09'), card, job('3', '2026-10-10', null)], estimates: [quote('q', 480, { status: 'ACCEPTED' })] })).toEqual([480, null]);
  });
  it('sumuje kosztorysy po dacie utworzenia, a serwisy po dacie wykonania', () => {
    const r = computeStats({ today: '2027-01-01', users: [], bicycles: [], audit: [], visits: [], history: [], appointments: [], cards: [job('k', '2026-12-30', '2027-01-01'), job('n', '2026-12-30', '2026-12-31', { bicycleId: 'x' })],
      estimates: [quote('q', 480, { status: 'ACCEPTED', createdAt: at('2026-12-30') }), quote('r', 100, { status: 'REJECTED', createdAt: at('2026-12-30') }), quote('s', 20.5, { status: 'DRAFT', createdAt: at('2027-01-01') })] });
    expect(r.months.map((m) => [m.period, m.quotes, m.quotesValue, m.quotesAccepted, m.completedValue, m.unpriced])).toEqual([['2026-12', 2, 58000, 48000, 0, 1], ['2027-01', 1, 2050, 0, 48000, 0]]);
    expect(r.years.map((y) => [y.period, y.quotesValue, y.completedValue])).toEqual([['2026', 58000, 0], ['2027', 2050, 48000]]);
  });
});
