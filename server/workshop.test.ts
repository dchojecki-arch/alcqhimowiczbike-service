import { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { BikeService } from '../src/backend/bikeService';
import type { Store } from '../src/backend/store';
import { buildDemoSnapshot } from '../src/data/demo';
import type { User } from '../src/domain/entities';
import { closedReason, DEFAULT_BOOKING, holidayName, shopDay, shopHour, slotsFor } from '../src/domain/workshop';
import { CLIENT, entry, memoryStore, NOW, serviceOn, TECH } from '../src/test/fixtures';
import { migrationSql, pgliteClient } from './clients';
import { importSnapshot, PostgresStore } from './postgresStore';

const PIOTR: User = { id: 'usr_piotr', name: 'Piotr Kowalczyk', role: 'client', customerId: 'cus_piotr' };
let template: Blob | File;
beforeAll(async () => {
  const db = await PGlite.create();
  await db.exec(await migrationSql());
  await importSnapshot(new PostgresStore(pgliteClient(db)), await buildDemoSnapshot([], NOW));
  template = await db.dumpDataDir('none');
  await db.close();
}, 60_000);

// 20.12.2026 to niedziela. Najbliższe dni przyjęć: 21, 22 i 23 grudnia.
const visit = { id: null, bicycleId: 'bic_mtb', service: 'Mały serwis', note: '', day: '2026-12-21', hour: '09:00' };
const card = { bicycleId: 'bic_mtb', appointmentId: null, mileage: 2900, promisedOn: '2026-12-23', request: 'Głośny napęd', accessories: 'Zapięcie', note: 'Tylko dla serwisu', tasks: [{ id: null, text: 'Wymień łańcuch', componentId: 'chain' }, { id: null, text: 'Jazda próbna', componentId: null }] };

it('kalendarz zna święta, godziny i czas w Polsce', () => {
  expect(holidayName('2027-03-29')).toMatch(/wielkanocny/i);
  expect(holidayName('2027-05-27')).toMatch(/boże ciało/i);
  expect(holidayName('2026-12-24')).toBeTruthy();
  expect(holidayName('2024-12-24')).toBeNull();
  expect(slotsFor(DEFAULT_BOOKING, '2026-12-21')).toHaveLength(18);
  expect(slotsFor(DEFAULT_BOOKING, '2026-12-19').at(-1)).toBe('12:30');
  expect(slotsFor(DEFAULT_BOOKING, '2026-12-20')).toEqual([]);
  expect(closedReason({ ...DEFAULT_BOOKING, closed: ['2026-12-21'] }, '2026-12-21')).toBeTruthy();
  expect([shopDay(new Date('2026-07-01T22:30:00Z')), shopHour(new Date('2026-07-01T22:30:00Z'))]).toEqual(['2026-07-02', '00:30']);
});

describe.each<[string, () => Promise<Store>]>([['pamięć', memoryStore], ['Postgres', async () => new PostgresStore(pgliteClient(await PGlite.create({ loadDataDir: template })))]])('kalendarz i karta serwisowa: %s', (_n, open) => {
  let store: Store, s: BikeService, clock: Date;
  beforeEach(async () => { clock = NOW; store = await open(); s = serviceOn(store, () => clock); }, 30_000);
  /** Zegar testu stoi, więc kolejność powiadomień z tej samej chwili jest dowolna. */
  const notice = async (user: User, title: string) => (await s.listNotifications(user)).find((n) => n.title === title && n.createdAt === NOW.toISOString());
  const booking = async (patch: Partial<typeof DEFAULT_BOOKING>) => { const x = await s.getSettings(TECH); await s.saveSettings(TECH, { ...x, booking: { ...x.booking, ...patch } }); };

  it('klient prosi o termin, a serwis go potwierdza i przesuwa', async () => {
    const a = await s.saveAppointment(CLIENT, visit);
    expect(a.status).toBe('REQUESTED');
    expect(await notice(TECH, 'Klient prosi o termin')).toMatchObject({ bicycleId: 'bic_mtb', view: 'calendar' });
    await expect(s.saveAppointment(CLIENT, { ...visit, day: '2026-12-22' })).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(s.saveAppointment(CLIENT, { ...visit, id: a.id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect((await s.saveAppointment(TECH, { ...visit, id: a.id })).status).toBe('CONFIRMED');
    expect(await notice(CLIENT, 'Termin serwisu potwierdzony')).toMatchObject({ bicycleId: 'bic_mtb' });
    await s.saveAppointment(TECH, { ...visit, id: a.id, hour: '11:15' });
    expect(await notice(CLIENT, 'Nowy termin serwisu')).toMatchObject({ bicycleId: 'bic_mtb', body: expect.stringContaining('11:15') });
    expect((await s.cancelAppointment(CLIENT, { id: a.id, reason: 'Wyjazd' })).status).toBe('CANCELLED');
    await expect(s.cancelAppointment(CLIENT, { id: a.id, reason: '' })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect((await s.saveAppointment(CLIENT, visit)).status).toBe('REQUESTED');
  });

  it('klient wybiera tylko wolne dni i godziny, a serwisant może zapisać poza nimi', async () => {
    expect((await s.listBookingDays(CLIENT)).slice(0, 4).map((d) => d.day)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-28']);
    for (const bad of [{ day: '2026-12-20' }, { day: '2026-12-25' }, { day: '2026-12-27' }, { day: '2027-06-01' }, { hour: '08:00' }, { hour: '09:10' }]) await expect(s.saveAppointment(CLIENT, { ...visit, ...bad }), JSON.stringify(bad)).rejects.toMatchObject({ code: 'INVALID' });
    await expect(s.saveAppointment(TECH, { ...visit, day: '2026-12-19' })).rejects.toMatchObject({ code: 'INVALID' });
    await booking({ dailyLimit: 1 });
    // 21 grudnia jest już wizyta z danych demonstracyjnych.
    expect((await s.listBookingDays(CLIENT))[0]!.day).toBe('2026-12-23');
    await expect(s.saveAppointment(CLIENT, visit)).rejects.toMatchObject({ code: 'INVALID' });
    expect((await s.saveAppointment(TECH, visit)).status).toBe('CONFIRMED');
    await booking({ enabled: false });
    expect(await s.listBookingDays(CLIENT)).toEqual([]);
    await expect(s.saveAppointment(CLIENT, { ...visit, bicycleId: 'bic_city', day: '2026-12-23' })).rejects.toMatchObject({ code: 'INVALID' });
  });

  it('klient widzi tylko swoje wizyty i naprawy, bez notatek serwisu', async () => {
    const all = { from: '2026-12-01', to: '2027-01-31' };
    expect(await s.listAppointments(CLIENT, all)).toEqual([]);
    const own = await s.listAppointments(PIOTR, all);
    const staff = await s.listAppointments(TECH, all);
    expect(own.length).toBe(staff.filter((a) => a.bicycleId).length);
    expect(staff.filter((a) => a.guest)).toHaveLength(1);
    await expect(s.cancelAppointment(CLIENT, { id: own[0]!.id, reason: '' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(s.saveAppointment(PIOTR, visit)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const c = await s.receiveBicycle(TECH, card);
    const mine = await s.listRepairs(CLIENT);
    expect(mine[0]).toMatchObject({ number: c.number, status: 'RECEIVED' });
    expect(JSON.stringify(mine)).not.toMatch(/Tylko dla serwisu|Wymień łańcuch|tasks|note/);
    expect((await s.listRepairs(PIOTR)).some((r) => r.number === c.number)).toBe(false);
    for (const call of [() => s.listServiceCards(CLIENT), () => s.getIntake(CLIENT, 'bic_mtb'), () => s.receiveBicycle(CLIENT, card), () => s.setCardStatus(CLIENT, { id: c.id, status: 'READY' }), () => s.setCardTask(CLIENT, { cardId: c.id, taskId: c.tasks[0]!.id, done: true }), () => s.getCustomer(CLIENT, 'cus_anna'), () => s.updateBicycle(CLIENT, {})]) await expect(call()).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('przyjęcie roweru podpowiada zadania i prowadzi kartę aż do wydania', async () => {
    const intake = await s.getIntake(TECH, 'bic_mtb');
    expect(intake.hints.map((h) => h.source)).toEqual(expect.arrayContaining(['ISSUE', 'HISTORY']));
    expect(intake.hints.filter((h) => h.componentId === 'chain')).toHaveLength(1);
    const a = await s.saveAppointment(CLIENT, visit);
    await expect(s.receiveBicycle(TECH, { ...card, mileage: 10 })).rejects.toMatchObject({ code: 'INVALID' });
    await expect(s.receiveBicycle(TECH, { ...card, tasks: [{ id: null, text: 'Bateria', componentId: 'battery' }] })).rejects.toMatchObject({ code: 'INVALID' });
    const c = await s.receiveBicycle(TECH, { ...card, appointmentId: a.id });
    expect(c).toMatchObject({ number: 'S/2026/0004', status: 'RECEIVED', technicianName: TECH.name });
    expect((await store.get('appointments', a.id))!.status).toBe('ARRIVED');
    expect((await store.get('bicycles', 'bic_mtb'))!.mileage).toBe(2900);
    expect((await s.getIntake(TECH, 'bic_mtb')).activeCard).toBe(c.number);
    await expect(s.receiveBicycle(TECH, card)).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(s.saveAppointment(CLIENT, { ...visit, day: '2026-12-22' })).rejects.toMatchObject({ code: 'CONFLICT' });
    // Wpis z naprawy trafia do zlecenia tej wizyty.
    expect((await s.createComponentServiceEntry(TECH, entry({ serviceOrderId: c.serviceOrderId }))).serviceOrderId).toBe(c.serviceOrderId);
    const started = await s.setCardTask(TECH, { cardId: c.id, taskId: c.tasks[0]!.id, done: true });
    expect(started).toMatchObject({ status: 'IN_PROGRESS', tasks: [{ doneBy: TECH.name }, { doneAt: null }] });
    const edited = await s.saveServiceCard(TECH, { id: c.id, promisedOn: '2026-12-28', request: c.request, accessories: '', note: 'Nowa notatka', tasks: [{ ...started.tasks[0]!, text: 'Łańcuch wymieniony' }, { id: null, text: 'Umyć rower', componentId: null }] });
    expect(edited.tasks.map((t) => [t.text, Boolean(t.doneAt)])).toEqual([['Łańcuch wymieniony', true], ['Umyć rower', false]]);
    await s.setCardStatus(TECH, { id: c.id, status: 'READY' });
    expect(await notice(CLIENT, 'Rower jest gotowy do odbioru')).toMatchObject({ bicycleId: 'bic_mtb' });
    await s.setCardStatus(TECH, { id: c.id, status: 'RELEASED' });
    expect((await store.get('orders', c.serviceOrderId))!.status).toBe('CLOSED');
    await expect(s.setCardTask(TECH, { cardId: c.id, taskId: edited.tasks[1]!.id, done: true })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect((await s.receiveBicycle(TECH, card)).number).toBe('S/2026/0005');
  });

  it('serwis zapisuje osobę bez konta, a klient jej nie widzi', async () => {
    const quick = { ...visit, bicycleId: null, guest: { name: 'Pan Marek', phone: '600 100 200', bike: 'Kross Level' } };
    await expect(s.saveAppointment(CLIENT, quick)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(s.saveAppointment(TECH, { ...quick, guest: { ...quick.guest, name: '' } })).rejects.toMatchObject({ code: 'INVALID', fields: { 'guest.name': expect.any(String) } });
    await expect(s.saveAppointment(TECH, { ...quick, guest: null })).rejects.toMatchObject({ code: 'INVALID' });
    await expect(s.saveAppointment(TECH, { ...quick, bicycleId: 'bic_mtb' })).rejects.toMatchObject({ code: 'INVALID' });
    const free = async () => (await s.listBookingDays(CLIENT)).find((d) => d.day === visit.day)?.free ?? 0;
    const before = await free();
    const told = (await store.find('notifications', {})).length;
    const a = await s.saveAppointment(TECH, quick);
    expect(a).toMatchObject({ status: 'CONFIRMED', bicycleId: null, guest: { phone: '+48600100200' } });
    expect(await free()).toBe(before - 1);
    const seen = async (user: User) => (await s.listAppointments(user, { from: visit.day, to: '2026-12-31' })).find((x) => x.id === a.id);
    expect(await seen(TECH)).toMatchObject({ bikeLabel: 'Kross Level', customerName: 'Pan Marek', customerPhone: '+48600100200' });
    expect(await seen(CLIENT)).toBeUndefined();
    await expect(s.cancelAppointment(CLIENT, { id: a.id, reason: '' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(s.saveAppointment(TECH, { ...visit, id: a.id })).rejects.toMatchObject({ code: 'INVALID' });
    expect(await s.saveAppointment(TECH, { ...quick, id: a.id, hour: '11:00', guest: { name: 'Marek', phone: null, bike: '' } })).toMatchObject({ hour: '11:00', guest: { name: 'Marek' } });
    expect((await store.find('notifications', {})).length).toBe(told);
    await s.remindVisits();
    expect((await store.find('notifications', {})).filter((n) => n.id.startsWith('visit_') && n.id.includes(a.id))).toEqual([]);
    const other = await s.saveAppointment(TECH, quick);
    expect(await s.cancelAppointment(TECH, { id: other.id, reason: 'Nie przyjedzie' })).toMatchObject({ status: 'CANCELLED' });
    // Przy przyjęciu wizyta dostaje rower z bazy i od tej chwili należy do klienta.
    await s.receiveBicycle(TECH, { ...card, appointmentId: a.id });
    expect(await store.get('appointments', a.id)).toMatchObject({ status: 'ARRIVED', bicycleId: 'bic_mtb', guest: null });
    expect(await seen(CLIENT)).toMatchObject({ customerName: 'Anna Nowak' });
  });

  it('kroki wizyty dają kosztorys i zadania na karcie, a klient widzi tylko wysłany kosztorys', async () => {
    expect((await s.getSettings(TECH)).prices).toContainEqual({ name: 'Zalanie i odpowietrzenie hamulców hydraulicznych', price: 8000, priceTo: null });
    expect((await s.getSettings(TECH)).prices).toContainEqual({ name: 'Wymiana dętki lub opony', price: 3000, priceTo: 5000 });
    expect((await s.getSettings(CLIENT)).prices).toHaveLength(32);
    // Usługa z ceną od razu daje krok, a zmiana usługi zmienia jego cenę.
    const b = await s.saveAppointment(TECH, { ...visit, service: 'Mały serwis', steps: undefined });
    expect(b.steps).toMatchObject([{ text: 'Mały serwis', price: 20000 }]);
    expect((await s.saveAppointment(TECH, { ...visit, id: b.id, service: 'Duży serwis' })).steps).toMatchObject([{ text: 'Duży serwis', price: 30000 }]);
    const a = await s.saveAppointment(TECH, { ...visit, staffNote: 'Sprawdzić przewód' }), step = (text: string, price: number | null, id: string | null = null) => ({ id, text, price });
    await expect(s.saveVisitPlan(CLIENT, { id: a.id, steps: [], estimate: false })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(s.saveVisitPlan(TECH, { id: a.id, steps: [step('x', -1)], estimate: false })).rejects.toMatchObject({ code: 'INVALID' });
    await expect(s.saveVisitPlan(TECH, { id: a.id, steps: [step('Jazda próbna', null)], estimate: true })).rejects.toMatchObject({ code: 'INVALID' });
    const first = await s.saveVisitPlan(TECH, { id: a.id, steps: [step('Odpowietrzanie hamulców', 8000), step('Jazda próbna', null)], estimate: true });
    expect(first.estimate).toMatchObject({ status: 'DRAFT' });
    const period = { from: visit.day, to: visit.day };
    expect((await s.listAppointments(CLIENT, period)).find((x) => x.id === a.id)).toMatchObject({ steps: null, estimateId: null, estimate: null, staffNote: null });
    expect((await s.listEstimates(CLIENT, 'bic_mtb')).some((e) => e.id === first.estimateId)).toBe(false);
    // Przesunięcie wizyty nie gubi kroków, a szkic idzie za zmianą cen.
    await s.saveAppointment(TECH, { ...visit, id: a.id, hour: '12:00' });
    const [brakes, ride] = first.steps!;
    expect((await store.get('appointments', a.id))!.staffNote).toBe('Sprawdzić przewód');
    await s.saveVisitPlan(TECH, { id: a.id, steps: [step('Odpowietrzanie hamulców', 9000, brakes!.id), step('Jazda próbna', null, ride!.id)], estimate: false });
    const draft = async () => (await store.get('estimates', first.estimateId!))!;
    expect((await draft()).items).toMatchObject([{ name: 'Odpowietrzanie hamulców', unitPrice: 9000, kind: 'LABOUR' }]);
    await s.sendEstimate(TECH, { id: first.estimateId });
    const c = await s.receiveBicycle(TECH, { ...card, appointmentId: a.id, tasks: [{ id: brakes!.id, text: brakes!.text, componentId: null }, { id: ride!.id, text: ride!.text, componentId: null }] });
    expect(c.tasks.map((t) => t.id)).toEqual([brakes!.id, ride!.id]);
    await s.setCardTask(TECH, { cardId: c.id, taskId: brakes!.id, done: true });
    // Usunięty krok znika z karty, chyba że jest już zrobiony. Wysłany kosztorys się nie zmienia.
    await s.saveVisitPlan(TECH, { id: a.id, steps: [step('Wymiana klocków', 5000)], estimate: false });
    expect((await store.get('serviceCards', c.id))!.tasks.map((t) => t.text)).toEqual(['Odpowietrzanie hamulców', 'Wymiana klocków']);
    expect((await draft()).items).toHaveLength(1);
    await expect(s.saveVisitPlan(TECH, { id: a.id, steps: [step('Wymiana klocków', 5000)], estimate: true })).rejects.toMatchObject({ code: 'CONFLICT' });
    const g = await s.saveAppointment(TECH, { ...visit, bicycleId: null, guest: { name: 'Marek', phone: null, bike: '' } });
    expect((await s.saveVisitPlan(TECH, { id: g.id, steps: [step('Odpowietrzanie hamulców', 8000)], estimate: false })).steps).toHaveLength(1);
    await expect(s.saveVisitPlan(TECH, { id: g.id, steps: [step('Odpowietrzanie hamulców', 8000)], estimate: true })).rejects.toMatchObject({ code: 'INVALID' });
  });

  it('urlop nie zamyka serwisu, blokada i święto tak, a święto można otworzyć', async () => {
    const mark = { kind: 'BLOCKED', employee: null, fromDay: '2026-12-22', toDay: '2026-12-23', note: 'Remont' }, days = async () => (await s.listBookingDays(CLIENT)).map((d) => d.day);
    for (const f of [s.saveDayMark, s.removeDayMark, s.listDayMarks]) await expect(f(CLIENT, mark)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const leave = { kind: 'LEAVE', employee: 'rafik', fromDay: '2026-12-21', toDay: '2026-12-22', note: '' };
    await expect(s.saveDayMark(TECH, { ...leave, employee: null })).rejects.toMatchObject({ code: 'INVALID' });
    await expect(s.saveDayMark(TECH, { ...leave, toDay: '2026-12-20' })).rejects.toMatchObject({ code: 'INVALID' });
    await s.saveDayMark(TECH, leave);
    await expect(s.saveDayMark(TECH, { ...leave, fromDay: '2026-12-22' })).rejects.toMatchObject({ code: 'INVALID' });
    expect(await days()).toEqual(expect.arrayContaining(['2026-12-21', '2026-12-22', '2026-12-23']));
    const m = await s.saveDayMark(TECH, mark);
    expect(await days()).not.toContain('2026-12-22');
    const a = await s.saveAppointment(TECH, visit);
    for (const input of [{ ...visit, day: '2026-12-23' }, { ...visit, id: a.id, day: '2026-12-22' }]) await expect(s.saveAppointment(TECH, input)).rejects.toMatchObject({ code: 'INVALID', fields: { day: expect.stringContaining('zablokowany') } });
    await expect(s.saveAppointment(CLIENT, { ...visit, bicycleId: 'bic_city', day: '2026-12-22' })).rejects.toMatchObject({ code: 'INVALID' });
    await s.removeDayMark(TECH, { id: m.id });
    await expect(s.removeDayMark(TECH, { id: m.id })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect((await s.listDayMarks(TECH, { from: '2026-12-21', to: '2026-12-23' })).map((x) => x.kind)).not.toContain('BLOCKED');
    await s.saveAppointment(TECH, { ...visit, id: a.id, day: '2026-12-22' });
    // Wigilia jest zamknięta, dopóki serwis jej nie otworzy.
    await expect(s.saveAppointment(TECH, { ...visit, day: '2026-12-24' })).rejects.toMatchObject({ code: 'INVALID' });
    await s.saveDayMark(TECH, { kind: 'OPEN', employee: null, fromDay: '2026-12-24', toDay: '2026-12-24', note: '' });
    expect(await days()).toContain('2026-12-24');
    expect((await s.saveAppointment(TECH, { ...visit, day: '2026-12-24' })).status).toBe('CONFIRMED');
  });

  it('przypomnienie o wizycie wychodzi raz, dzień przed terminem', async () => {
    await s.saveAppointment(TECH, visit);
    const count = async () => (await s.listNotifications(CLIENT)).filter((n) => n.title === 'Jutro serwis roweru').length;
    await s.remindVisits(); await s.remindVisits();
    expect(await count()).toBe(1);
    clock = new Date('2026-12-21T10:00:00Z');
    await s.remindVisits();
    expect(await count()).toBe(1);
  });

  it('serwisant poprawia dane klienta i roweru, a rodzaj zmienia tylko bez historii', async () => {
    await s.saveCustomer(TECH, { id: 'cus_anna', name: 'Anna Nowak-Lis', phone: '600 100 200', email: 'a@example.com' });
    const c = await s.getCustomer(TECH, 'cus_anna');
    expect(c).toMatchObject({ name: 'Anna Nowak-Lis', phone: '+48600100200' });
    expect(c.bikes.find((b) => b.id === 'bic_mtb')).toMatchObject({ openIssues: 1, typeEditable: false });
    expect(c.bikes.find((b) => b.id === 'bic_full')!.activeCard).toMatchObject({ status: 'WAITING' });
    const facts = { brand: 'KTM', model: 'Myroon', type: 'mountain-bike', year: 2025, serialNumber: 'X1', frameNumber: null, mileage: 3000 };
    expect(await s.updateBicycle(TECH, { id: 'bic_mtb', ...facts })).toMatchObject({ brand: 'KTM', mileage: 3000, customerId: 'cus_anna' });
    await expect(s.updateBicycle(TECH, { id: 'bic_mtb', ...facts, mileage: 1 })).rejects.toMatchObject({ code: 'INVALID' });
    await expect(s.updateBicycle(TECH, { id: 'bic_mtb', ...facts, type: 'ebike' })).rejects.toMatchObject({ code: 'INVALID' });
    const fresh = await s.createBicycle(TECH, { customerId: 'cus_anna', customerName: '', customerPhone: null, customerEmail: null, ...facts, mileage: 0, optionalParts: [] });
    const has = async () => (await store.find('components', { bicycleId: fresh.bicycleId })).some((x) => x.componentRegistryId === 'battery');
    expect(await has()).toBe(false);
    await s.updateBicycle(TECH, { id: fresh.bicycleId, ...facts, mileage: 0, type: 'ebike' });
    expect(await has()).toBe(true);
    await s.updateBicycle(TECH, { id: fresh.bicycleId, ...facts, mileage: 0, type: 'road-bike' });
    expect(await has()).toBe(false);
  });
});
