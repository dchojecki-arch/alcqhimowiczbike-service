import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { fakeBase44 } from '../base44/fake';
import { emptySnapshot, MemoryStore, type Store } from '../src/backend/store';
import type { User } from '../src/domain/entities';
import { shopDay } from '../src/domain/workshop';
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
  for (const k of ['registered', 'completed', 'newClients', 'newBikes', 'entries', 'estimatesValue'] as const)
    expect(r.months.filter((m) => m.period.startsWith('2026')).reduce((a, m) => a + m[k], 0)).toBe(r.years.find((y) => y.period === '2026')![k]);
  expect(r.undated).toBe(0);
});
