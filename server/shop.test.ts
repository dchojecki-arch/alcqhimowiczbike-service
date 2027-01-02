import { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAuth } from '../src/backend/auth';
import type { BikeService } from '../src/backend/bikeService';
import type { ServiceError } from '../src/backend/errors';
import { assertBikeModel } from '../src/backend/glb';
import { normalizeCustomerNumber } from '../src/backend/passwords';
import { scrubPersonal } from '../src/backend/shopService';
import type { Store } from '../src/backend/store';
import { buildDemoSnapshot, DEMO_LOGINS } from '../src/data/demo';
import { BICYCLE_TYPES, type User } from '../src/domain/entities';
import { TYPICAL_PARTS } from '../src/domain/registry';
import { DEFAULT_SETTINGS, earnsStamp, estimateTotal, inspectionState, MODEL_DATA_PREFIX, MODEL_MAX_BYTES } from '../src/domain/shop';
import { CLIENT, memoryStore, modelData, NOW, serviceOn, TECH } from '../src/test/fixtures';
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
const openDb = () => PGlite.create({ loadDataDir: template });

const draft = { id: null, bicycleId: 'bic_mtb', diagnosis: 'Klocki starte do blachy.', validUntil: '2027-01-10', items: [
  { kind: 'PART', componentId: 'rear_brake_pads', name: 'Klocki hamulcowe', reason: 'Zużyte', quantity: 2, unitPrice: 6500 }, { kind: 'LABOUR', componentId: null, name: 'Montaż', reason: '', quantity: 1, unitPrice: 25100 }] };

describe.each<[string, () => Promise<Store>]>([['pamięć', memoryStore], ['Postgres', async () => new PostgresStore(pgliteClient(await openDb()))]])('obsługa klienta: %s', (_n, open) => {
  let store: Store, s: BikeService, clock: Date;
  beforeEach(async () => { clock = NOW; store = await open(); s = serviceOn(store, () => clock); }, 30_000);
  const auth = () => createAuth({ store, now: () => clock, iterations: 1000 });

  it('kosztorys przechodzi od diagnozy przez decyzję klienta do odbioru roweru', async () => {
    const e = await s.saveEstimate(TECH, draft);
    expect(e.number).toMatch(/^K\/2026\/\d{4}$/);
    expect(estimateTotal(e)).toBe(38100);
    expect((await s.listEstimates(CLIENT, 'bic_mtb')).some((x) => x.id === e.id)).toBe(false);
    const sent = await s.sendEstimate(TECH, { id: e.id });
    expect((await s.listNotifications(CLIENT))[0]).toMatchObject({ title: 'Kosztorys czeka na Twoją decyzję', view: 'estimates', readAt: null, body: expect.stringContaining('381,00 zł') });
    const ok = await s.decideEstimate(CLIENT, { id: e.id, revision: sent.revision, accept: true, note: 'Proszę działać' });
    expect(ok).toMatchObject({ status: 'ACCEPTED', decisionNote: 'Proszę działać' });
    expect((await s.listServiceOrders(TECH, 'bic_mtb')).find((o) => o.id === ok.serviceOrderId)).toMatchObject({ status: 'OPEN' });
    expect((await s.listNotifications(TECH)).some((n) => n.title === 'Klient zaakceptował kosztorys' && n.createdAt === NOW.toISOString())).toBe(true);
    const before = (await s.getLoyaltyCard(CLIENT, 'bic_mtb')).balance;
    await s.completeEstimate(TECH, { id: e.id });
    expect((await s.getLoyaltyCard(CLIENT, 'bic_mtb')).balance).toBe(before + 1);
    expect((await s.listServiceOrders(TECH, 'bic_mtb')).find((o) => o.id === ok.serviceOrderId)).toMatchObject({ status: 'CLOSED' });
    await expect(s.completeEstimate(TECH, { id: e.id })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('o kosztorysie decyduje tylko właściciel roweru i tylko o wersji, którą widział', async () => {
    const e = await s.saveEstimate(TECH, draft);
    const first = await s.sendEstimate(TECH, { id: e.id });
    const yes = { id: e.id, revision: first.revision, accept: true, note: '' };
    await expect(s.decideEstimate(TECH, yes)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(s.decideEstimate(PIOTR, yes)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(s.saveEstimate(TECH, { ...draft, id: e.id })).rejects.toMatchObject({ code: 'CONFLICT' });
    await s.withdrawEstimate(TECH, { id: e.id });
    await expect(s.decideEstimate(CLIENT, yes)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await s.saveEstimate(TECH, { ...draft, id: e.id, items: [{ ...draft.items[0], unitPrice: 99900 }] });
    await s.sendEstimate(TECH, { id: e.id });
    await expect(s.decideEstimate(CLIENT, yes)).rejects.toMatchObject({ code: 'CONFLICT' });
    for (const f of [s.saveEstimate, s.sendEstimate, s.withdrawEstimate, s.completeEstimate]) await expect(f.call(s, CLIENT, {})).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('odrzucony kosztorys nie otwiera zlecenia, a przeterminowanego nie da się zaakceptować', async () => {
    const e = await s.saveEstimate(TECH, draft);
    const { revision } = await s.sendEstimate(TECH, { id: e.id });
    clock = new Date('2027-01-11T10:00:00Z');
    await expect(s.decideEstimate(CLIENT, { id: e.id, revision, accept: true, note: '' })).rejects.toMatchObject({ code: 'INVALID' });
    expect(await s.decideEstimate(CLIENT, { id: e.id, revision, accept: false, note: 'Za drogo' })).toMatchObject({ status: 'REJECTED', serviceOrderId: null });
  });

  it('odrzuca błędny kosztorys', async () => {
    for (const [patch, field] of [[{ items: [] }, 'items'], [{ diagnosis: '' }, 'diagnosis'], [{ validUntil: '2026-01-01' }, 'validUntil'], [{ items: [{ ...draft.items[0], componentId: 'motor' }] }, 'items.0.componentId'], [{ items: [{ ...draft.items[0], unitPrice: -1 }] }, 'items.0.unitPrice']] as const)
      await expect(s.saveEstimate(TECH, { ...draft, ...patch }), field).rejects.toMatchObject({ code: 'INVALID', fields: { [field]: expect.any(String) } });
  });

  it('klient loguje się numerem klienta w dowolnym zapisie, a numer roweru nie jest loginem', async () => {
    for (const login of ['KL-100001', 'kl 100 001', '100001']) {
      const { token } = await auth().login({ login, password: DEMO_LOGINS.client.password });
      expect(await auth().authenticate(token)).toMatchObject({ id: CLIENT.id });
    }
    await expect(auth().login({ login: 'BK-DEMO-0001', password: DEMO_LOGINS.client.password })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    const { token } = await auth().login(DEMO_LOGINS.technician);
    expect(await auth().authenticate(token)).toMatchObject({ role: 'technician' });
    clock = new Date(NOW.getTime() + 13 * 3_600_000);
    expect(await auth().authenticate(token)).toBeNull();
    expect(await auth().authenticate('0'.repeat(64))).toBeNull();
  });

  it('nieznany numer i złe hasło dają ten sam błąd, a po pięciu próbach logowanie się blokuje', async () => {
    const wrong = { code: 'UNAUTHENTICATED', message: 'Numer lub hasło się nie zgadza.' };
    await expect(auth().login({ login: 'KL-999999', password: 'x' })).rejects.toMatchObject(wrong);
    for (let i = 0; i < 5; i++) await expect(auth().login({ login: 'KL-100001', password: 'x' })).rejects.toMatchObject(wrong);
    await expect(auth().login(DEMO_LOGINS.client)).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    clock = new Date(NOW.getTime() + 16 * 60_000);
    await expect(auth().login(DEMO_LOGINS.client)).resolves.toBeTruthy();
  });

  it('nowe hasło unieważnia stare hasło i otwarte sesje', async () => {
    const a = auth();
    const { token } = await a.login(DEMO_LOGINS.client);
    const access = await s.issueAccess(TECH, { id: 'bic_mtb' });
    expect(access).toMatchObject({ customerNumber: 'KL-100001', password: expect.stringMatching(/^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/) });
    expect(await a.authenticate(token)).toBeNull();
    await expect(a.login(DEMO_LOGINS.client)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    const next = await a.login({ login: access.customerNumber, password: access.password });
    await expect(a.changePassword(CLIENT, { current: 'zle', next: 'nowe-haslo-2026' })).rejects.toMatchObject({ fields: { current: expect.any(String) } });
    await a.changePassword(CLIENT, { current: access.password, next: 'nowe-haslo-2026' });
    expect(await a.authenticate(next.token)).toBeNull();
    await expect(a.login({ login: access.customerNumber, password: 'nowe-haslo-2026' })).resolves.toBeTruthy();
    expect(JSON.stringify(await store.find('credentials', {}))).not.toContain('nowe-haslo');
  });

  it('konto serwisanta: nowe hasło, zajęty login i wejście właściciela bez hasła startowego', async () => {
    const a = auth();
    const jan = await s.saveStaff(TECH, { id: null, name: 'Jan Testowy', login: 'Jan' });
    expect(jan).toMatchObject({ login: 'jan', password: expect.any(String) });
    const { token, user } = await a.login({ login: 'jan', password: jan.password });
    expect(user).toMatchObject({ role: 'technician', name: 'Jan Testowy' });
    await expect(s.saveStaff(TECH, { id: null, name: 'Inny Jan', login: 'jan' })).rejects.toMatchObject({ fields: { login: expect.any(String) } });
    await expect(s.saveStaff(TECH, { id: null, name: 'Numer', login: 'kl100001' })).rejects.toMatchObject({ fields: { login: expect.any(String) } });
    await expect(s.saveStaff(TECH, { id: CLIENT.id, name: 'Obcy', login: 'jan' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const next = await s.saveStaff(TECH, { id: jan.id, name: jan.name, login: 'jan' });
    expect(await a.authenticate(token)).toBeNull();
    await expect(a.login({ login: 'jan', password: jan.password })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(a.login({ login: 'jan', password: next.password })).resolves.toBeTruthy();
    expect((await s.listStaff(TECH)).map((x) => x.login).sort()).toEqual(['jan', 'serwis']);
    const first = await a.ownerLogin('Właściciel Testowy'), second = await a.ownerLogin('Zmieniona nazwa');
    expect(second.user).toEqual(first.user);
    expect(await a.authenticate(first.token)).toMatchObject({ role: 'technician' });
  });

  it('każdy rodzaj roweru można dodać, a full ma wahacz zamiast tylnego trójkąta', async () => {
    const input = { customerId: 'cus_anna', customerName: '', customerPhone: null, customerEmail: null, brand: 'Demo', model: 'Test', year: null, serialNumber: null, frameNumber: null, mileage: 0 };
    for (const type of BICYCLE_TYPES) {
      const { bicycleId } = await s.createBicycle(TECH, { ...input, type, optionalParts: TYPICAL_PARTS[type] });
      const parts = (await s.getBicycleComponents(TECH, bicycleId)).map((c) => c.component.componentRegistryId);
      const full = type === 'full-suspension-bike';
      for (const id of ['rear_suspension', 'rear_shock', 'shock_mounts', 'swingarm', 'rocker_link', 'suspension_bearings']) expect(parts.includes(id), `${type} ${id}`).toBe(full);
      for (const id of ['rear_triangle', 'chain_stays', 'seat_stays']) expect(parts.includes(id), `${type} ${id}`).toBe(!full);
    }
  });

  it('nowy klient z rowerem dostaje działający numer i hasło oraz widzi tylko swój rower', async () => {
    const input = { customerId: null, customerName: 'Ewa Testowa', customerPhone: '600 100 200', customerEmail: null, brand: 'Demo', model: 'Nowy', type: 'gravel-bike', year: 2026, serialNumber: null, frameNumber: null, mileage: 0, optionalParts: ['front_fork'] };
    const access = await s.createBicycle(TECH, input);
    expect(normalizeCustomerNumber(access.customerNumber)).toBe(access.customerNumber);
    const { user } = await auth().login({ login: access.customerNumber, password: access.password });
    expect((await s.listBicycles(user)).map((b) => b.bicycle.id)).toEqual([access.bicycleId]);
    const parts = (await s.getBicycleComponents(user, access.bicycleId)).map((c) => c.component.componentRegistryId);
    expect(parts).toContain('front_fork');
    expect(parts).not.toContain('motor');
    expect(await s.createBicycle(TECH, { ...input, customerId: user.customerId })).toMatchObject({ password: null, customerName: 'Ewa Testowa' });
    for (const f of [s.createBicycle, s.issueAccess, s.listCustomers, s.saveSettings, s.saveComponent, s.addWarranty, s.completeInspection, s.changeLoyalty, s.sendMessage, s.getChannels, s.saveCustomer, s.getCustomer, s.updateBicycle, s.listDeliveries, s.listStaff, s.saveStaff]) await expect((async () => (f as (u: User, raw: unknown) => unknown).call(s, CLIENT, {}))()).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('paszport do sprzedaży nie zawiera danych klienta, kosztów ani numeru do logowania', async () => {
    await s.createComponentServiceEntry(TECH, { bicycleId: 'bic_mtb', componentId: 'saddle', serviceOrderId: null, serviceDate: '2026-12-20', serviceType: 'INSPECTION', description: 'Kontakt: Anna Nowak, 601 234 567, anna@example.com. Siodło sprawne.', mileage: 2810, statusAfter: 'GOOD', cost: 12345, replacedParts: [], recommendation: null, resolvedIssueIds: [], approved: true });
    const p = await s.getPassport(CLIENT, 'bic_mtb');
    const all = JSON.stringify(p);
    for (const secret of ['Nowak', 'Anna', '601 234', 'example.com', 'BK-DEMO', 'KL-1', 'cus_anna', 'Zieliński', '12345', 'cost', 'ord_']) expect(all, secret).not.toContain(secret);
    expect(p.entries[0]!.description).toContain('Siodło sprawne');
    expect(p.warranties[0]!.inspections.map((i) => i.doneAt !== null)).toEqual([true, true, false]);
    await expect(s.getPassport(PIOTR, 'bic_mtb')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('cyfrowy paszport: dokument z kosztorysami dopiero po wpłacie potwierdzonej przez serwis', async () => {
    const order = (action: string, user = CLIENT, bicycleId = 'bic_mtb') => s.changePassportOrder(user, { bicycleId, action });
    const doc = (user = CLIENT) => s.getPassportDocument(user, 'bic_mtb');
    expect(await s.getPassport(CLIENT, 'bic_mtb')).toMatchObject({ price: 8900, order: null });
    for (const u of [CLIENT, TECH]) await expect(doc(u)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(order('REQUEST', PIOTR)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(order('CANCEL')).rejects.toMatchObject({ code: 'CONFLICT' });

    await order('REQUEST');
    expect((await s.listNotifications(TECH)).find((n) => n.title === 'Zamówienie cyfrowego paszportu')).toMatchObject({ bicycleId: 'bic_mtb', view: 'passport' });
    await expect(order('REQUEST')).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(order('PAY')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(doc()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await order('CANCEL');
    expect((await s.getPassport(CLIENT, 'bic_mtb')).order).toBeNull();

    // Zamówienie zachowuje cenę, którą widział klient.
    await order('REQUEST');
    await s.saveSettings(TECH, { ...(await s.getSettings(TECH)), passportPrice: 12000 });
    expect(await order('PAY', TECH)).toMatchObject({ status: 'PAID', price: 8900 });
    await expect(order('PAY', TECH)).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(order('CANCEL')).rejects.toMatchObject({ code: 'CONFLICT' });
    expect((await s.listNotifications(CLIENT)).some((n) => n.title === 'Cyfrowy paszport jest gotowy')).toBe(true);

    // W dokumencie są tylko kosztorysy zaakceptowane, bez danych klienta i serwisanta.
    expect((await doc()).estimates).toEqual([]);
    const sent = await s.sendEstimate(TECH, { id: (await s.saveEstimate(TECH, { ...draft, diagnosis: 'Anna Nowak, 601 234 567: klocki starte.' })).id });
    await s.decideEstimate(CLIENT, { id: sent.id, revision: sent.revision, accept: true, note: 'Tajna uwaga' });
    const full = await doc();
    expect(full.estimates.map((e) => [e.number, estimateTotal(e), e.acceptedOn, e.completedAt])).toEqual([[sent.number, 38100, '2026-12-20', null]]);
    for (const secret of ['Nowak', '601 234', 'Tajna', 'Zieliński', 'BK-DEMO', 'KL-1', 'cus_anna']) expect(JSON.stringify(full), secret).not.toContain(secret);

    await order('CANCEL', TECH);
    await expect(doc()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect((await s.getPassport(CLIENT, 'bic_mtb')).price).toBe(12000);
    expect(await order('PAY', TECH)).toMatchObject({ price: 12000, requestedAt: null });
  });

  it('rower w 3D: zamówienie za 49 zł, wpłata potwierdzona przez serwis i model w aplikacji', async () => {
    const order = (action: string, user = CLIENT) => s.changeModelOrder(user, { bicycleId: 'bic_mtb', action });
    const upload = (file: string, user = TECH) => s.uploadModel(user, { bicycleId: 'bic_mtb', file });
    const own = async (user = CLIENT) => (await s.getBicycleModel(user, 'bic_mtb')).ownModelUrl;
    const glb = await modelData();
    expect(await s.getModelOffer(CLIENT, 'bic_mtb')).toEqual({ price: 4900, order: null });
    await expect(s.getModelOffer(PIOTR, 'bic_mtb')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(order('REQUEST', PIOTR)).rejects.toMatchObject({ code: 'NOT_FOUND' });

    await order('REQUEST');
    expect((await s.listNotifications(TECH)).some((n) => n.title === 'Zamówienie „Twój rower w 3D”')).toBe(true);
    await expect(order('PAY')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(upload(glb)).rejects.toMatchObject({ code: 'CONFLICT' });
    await s.saveSettings(TECH, { ...(await s.getSettings(TECH)), modelPrice: 9900 });
    expect(await order('PAY', TECH)).toMatchObject({ status: 'PAID', price: 4900, ready: false });
    await expect(order('CANCEL')).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(await own()).toBeNull();

    await expect(upload(glb, CLIENT)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await upload(glb);
    const first = await own();
    expect(first).toBeTruthy();
    // Oferta mówi tylko, że model jest gotowy. Nie podaje adresu pliku.
    expect((await s.getModelOffer(CLIENT, 'bic_mtb')).order).toEqual({ id: 'bic_mtb', bicycleId: 'bic_mtb', status: 'PAID', price: 4900, requestedAt: NOW.toISOString(), paidAt: NOW.toISOString(), ready: true });
    await expect(s.getBicycleModel(PIOTR, 'bic_mtb')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await s.listNotifications(CLIENT)).find((n) => n.title === 'Twój rower w 3D jest gotowy')).toMatchObject({ view: 'bike', bicycleId: 'bic_mtb' });
    await upload(glb);
    expect((await s.listNotifications(CLIENT)).some((n) => n.title === 'Nowa wersja modelu 3D Twojego roweru')).toBe(true);
    // Oba dodatki są niezależne.
    expect((await s.getPassport(CLIENT, 'bic_mtb')).order).toBeNull();

    // Cofnięta wpłata odłącza model, a nowe zamówienie go nie przywraca.
    await order('CANCEL', TECH);
    expect(await own()).toBeNull();
    expect(await s.getModelOffer(CLIENT, 'bic_mtb')).toEqual({ price: 9900, order: null });
    await order('REQUEST');
    await order('PAY', TECH);
    expect((await s.getModelOffer(CLIENT, 'bic_mtb')).order).toMatchObject({ price: 9900, ready: false });
    expect(await own()).toBeNull();
  });

  it('przegląd gwarancyjny: przypomnienie raz, zapis i przebieg', async () => {
    const reminders = async () => (await s.listNotifications(CLIENT)).filter((n) => n.title === 'Zbliża się przegląd gwarancyjny');
    expect(await reminders()).toHaveLength(1);
    expect(await reminders()).toHaveLength(1);
    const next = (await s.getWarranties(CLIENT, 'bic_mtb'))[0]!.inspections[2]!;
    const done = { id: next.id, doneAt: '2026-12-20', doneMileage: 2850, note: 'Bez uwag' };
    await expect(s.completeInspection(TECH, { ...done, doneAt: '2027-01-02' })).rejects.toMatchObject({ fields: { doneAt: expect.any(String) } });
    await s.completeInspection(TECH, done);
    await expect(s.completeInspection(TECH, done)).rejects.toMatchObject({ code: 'CONFLICT' });
    expect((await store.get('bicycles', 'bic_mtb'))!.mileage).toBe(2850);
    const w = { bicycleId: 'bic_road', title: 'Gwarancja', provider: null, startsAt: '2026-01-01', endsAt: '2027-01-01', terms: null, inspections: [{ name: 'Pierwszy', dueDate: '2028-01-01', dueMileage: null }] };
    await expect(s.addWarranty(TECH, w)).rejects.toMatchObject({ fields: { 'inspections.0.dueDate': expect.any(String) } });
  });

  it('karta lojalnościowa: nagroda dopiero po pełnej karcie i zgodnie z ustawieniami', async () => {
    const redeem = () => s.changeLoyalty(TECH, { bicycleId: 'bic_mtb', action: 'REDEEM', note: '' });
    await expect(redeem()).rejects.toMatchObject({ code: 'INVALID' });
    const { balance } = await s.getLoyaltyCard(CLIENT, 'bic_mtb');
    const settings = await s.getSettings(TECH);
    await s.saveSettings(TECH, { ...settings, loyalty: { ...settings.loyalty, stampsRequired: balance } });
    expect((await redeem()).balance).toBe(0);
    await s.saveSettings(TECH, { ...settings, loyalty: { ...settings.loyalty, enabled: false } });
    await expect(s.changeLoyalty(TECH, { bicycleId: 'bic_mtb', action: 'STAMP', note: 'Zakup' })).rejects.toMatchObject({ code: 'INVALID' });
  });

  it('serwisant edytuje część i dodaje brakującą, a zmiana trafia do dziennika', async () => {
    const facts = { bicycleId: 'bic_mtb', componentId: 'saddle', manufacturer: 'Demo', model: 'S1', catalogNumber: null, serialNumber: null, installationDate: '2026-12-01', mileageAtInstallation: 2700, specifications: { Szerokość: '145 mm' } };
    await s.saveComponent(TECH, facts);
    expect((await s.getComponentDetails(CLIENT, 'bic_mtb', 'saddle')).component).toMatchObject({ manufacturer: 'Demo', specifications: { Szerokość: '145 mm' }, status: 'UNKNOWN' });
    await s.saveComponent(TECH, { ...facts, componentId: 'bell', specifications: {} });
    expect((await s.getBicycleComponents(CLIENT, 'bic_mtb')).some((c) => c.component.componentRegistryId === 'bell')).toBe(true);
    await expect(s.saveComponent(TECH, { ...facts, componentId: 'skrzydlo' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await store.find('audit', { action: 'component.update' })).length).toBe(1);
  });

  it('powiadomienia trafiają tylko do adresata i dają się oznaczyć jako przeczytane', async () => {
    await s.sendMessage(TECH, { bicycleId: 'bic_road', title: 'Część dotarła', body: 'Zapraszamy na montaż.' });
    expect((await s.listNotifications(PIOTR))[0]).toMatchObject({ title: 'Część dotarła' });
    expect((await s.listNotifications(CLIENT)).some((n) => n.title === 'Część dotarła')).toBe(false);
    expect((await s.markNotificationsRead(CLIENT)).every((n) => n.readAt)).toBe(true);
    expect((await s.listNotifications(PIOTR))[0]!.readAt).toBeNull();
  });
});

describe('reguły pomocnicze', () => {
  it('model 3D: przyjmuje tylko kompletny plik GLB z nazwanymi częściami roweru', async () => {
    const good = Buffer.from((await modelData()).split(',')[1]!, 'base64');
    const url = (b: Uint8Array) => MODEL_DATA_PREFIX + Buffer.from(b).toString('base64');
    const pack = (gltf: object) => { const j = Buffer.from(JSON.stringify(gltf).padEnd(400)); const h = Buffer.alloc(20); [0x46546c67, 2, 20 + j.length, j.length, 0x4e4f534a].forEach((n, i) => h.writeUInt32LE(n, i * 4)); return url(Buffer.concat([h, j])); };
    expect(() => assertBikeModel(url(good))).not.toThrow();
    expect(() => assertBikeModel(pack({ nodes: [{ name: 'saddle' }] }))).not.toThrow();
    for (const [bad, why] of [
      [url(good.subarray(0, -7)), /kompletny/], [url(Buffer.from('<html></html>')), /kompletny/], [url(Buffer.from('a')), /kompletny/],
      [pack({ nodes: [{ name: 'Cube' }] }), /nazwanych części/], [pack({ nodes: [{ name: 'saddle' }], images: [{ uri: 'https://example.com/a.png' }] }), /innych plików/],
      [url(Buffer.alloc(MODEL_MAX_BYTES + 1)), /8 MB/],
    ] as const) try { assertBikeModel(bad); expect.unreachable(String(why)); } catch (e) { expect((e as ServiceError).fields?.file).toMatch(why); }
  });

  it('pieczątka należy się dopiero powyżej progu robocizny albo części', () => {
    const { loyalty } = DEFAULT_SETTINGS;
    const items = (LABOUR: number, PART: number) => ({ items: ([['LABOUR', LABOUR], ['PART', PART]] as const).map(([kind, unitPrice]) => ({ kind, unitPrice, quantity: 1, componentId: null, name: 'x', reason: '' })) });
    expect([[25000, 50000], [25001, 0], [0, 50001], [30000, 60000]].map(([l, p]) => earnsStamp(loyalty, items(l!, p!)))).toEqual([false, true, true, true]);
    expect(earnsStamp({ ...loyalty, enabled: false }, items(99999, 99999))).toBe(false);
  });
  it('stan przeglądu zależy od daty i przebiegu', () => {
    const i = { doneAt: null, dueDate: '2027-01-15', dueMileage: 4000 };
    expect([inspectionState(i, '2026-12-01', 100), inspectionState(i, '2026-12-20', 100), inspectionState(i, '2027-01-16', 100), inspectionState(i, '2026-12-01', 4001), inspectionState({ ...i, doneAt: '2026-12-01' }, '2028-01-01', 0)]).toEqual(['PLANNED', 'SOON', 'OVERDUE', 'OVERDUE', 'DONE']);
  });
  it('czyszczenie opisów nie psuje zwykłego tekstu', () => {
    expect(scrubPersonal('Opona 29 × 2,40, przebieg 2810 km, łożysko 6902', 'Jan Kowalski')).toBe('Opona 29 × 2,40, przebieg 2810 km, łożysko 6902');
  });
  it('baza nie pozwala zmienić zaakceptowanego kosztorysu ani pieczątek', async () => {
    const db = await openDb();
    await expect(db.query("update bike_service.estimates set items = '[]' where status = 'ACCEPTED'")).rejects.toThrow(/nie można zmienić/);
    await expect(db.query("update bike_service.estimates set status = 'DRAFT' where status = 'COMPLETED'")).rejects.toThrow(/nie wraca/);
    await expect(db.query('update bike_service.loyalty_events set points = 5')).rejects.toThrow(/tylko nowe wiersze/);
    await db.exec('create role anon; grant usage on schema bike_service to anon; grant select on all tables in schema bike_service to anon; set role anon;');
    for (const t of ['credentials', 'sessions', 'estimates', 'notifications', 'deliveries', 'passports', 'models']) expect((await db.query(`select * from bike_service.${t}`)).rows).toHaveLength(0);
  });
});
