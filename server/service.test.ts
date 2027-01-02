import { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { BikeService } from '../src/backend/bikeService';
import type { Store } from '../src/backend/store';
import { buildDemoSnapshot } from '../src/data/demo';
import { fakeBase44 } from '../base44/fake';
import { CLIENT, entry, memoryStore, NOW, PNG, serviceOn, TECH } from '../src/test/fixtures';
import { migrationSql, pgliteClient } from './clients';
import { importSnapshot, PostgresStore } from './postgresStore';

let template: Blob | File;
beforeAll(async () => {
  const db = await PGlite.create();
  await db.exec(await migrationSql());
  await importSnapshot(new PostgresStore(pgliteClient(db)), await buildDemoSnapshot());
  template = await db.dumpDataDir('none');
  await db.close();
}, 60_000);
const base44 = async () => (await fakeBase44(await buildDemoSnapshot([], NOW))).store;
const openDb = () => PGlite.create({ loadDataDir: template });
const postgres = async () => new PostgresStore(pgliteClient(await openDb()));

// Te same reguły muszą działać na pamięci przeglądarki, Postgresie i Base44.
describe.each<[string, () => Promise<Store>]>([['pamięć', memoryStore], ['Postgres', postgres], ['Base44', base44]])('usługa serwisowa: %s', (_name, open) => {
  let store: Store;
  let s: BikeService;
  beforeEach(async () => { store = await open(); s = serviceOn(store); }, 30_000);

  it('nowy wpis aktualizuje historię, status, dane części, przebieg i zalecenia', async () => {
    const saved = await s.createComponentServiceEntry(TECH, entry());
    const d = await s.getComponentDetails(TECH, 'bic_mtb', 'cassette');
    expect(d.component).toMatchObject({ status: 'REPLACED', catalogNumber: 'ABC', installationDate: '2026-12-20', mileageAtInstallation: 2900 });
    expect(d).toMatchObject({ lastServiceDate: '2026-12-20', lastReplacementDate: '2026-12-20', replacementCount: 1, mileageAtLastEntry: 2900 });
    expect((await s.getComponentHistory(TECH, 'bic_mtb', 'cassette'))[0]).toMatchObject({ id: saved.id, statusBefore: 'WORN', statusAfter: 'REPLACED', createdAt: '2026-12-20T10:00:00.000Z', order: { id: 'ord_mtb5' } });
    expect((await s.listBicycles(TECH)).find((b) => b.bicycle.id === 'bic_mtb')!.bicycle.mileage).toBe(2900);
    const recs = await s.getComponentRecommendations(TECH, 'bic_mtb', 'cassette');
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({ priority: 'LOW', dueDate: '2027-12-20', dueMileage: 5900 });
  });

  it('klient czyta swój rower, ale nie może niczego zmienić', async () => {
    expect((await s.listBicycles(CLIENT)).map((b) => b.bicycle.id).sort()).toEqual(['bic_city', 'bic_full', 'bic_mtb']);
    for (const attempt of [
      () => s.createComponentServiceEntry(CLIENT, entry()), () => s.updateComponentStatus(CLIENT, { bicycleId: 'bic_mtb', componentId: 'chain', status: 'GOOD', reason: 'test' }),
      () => s.correctServiceEntry(CLIENT, {}), () => s.uploadComponentPhoto(CLIENT, {}),
    ]) await expect(attempt()).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('cudzy i nieistniejący rower dają klientowi ten sam błąd', async () => {
    for (const id of ['bic_road', 'nie_ma']) for (const read of [s.getBicycleComponents(CLIENT, id), s.getServiceBook(CLIENT, id), s.getBicycleModel(CLIENT, id), s.getComponentHistory(CLIENT, id, 'chain')])
      await expect(read).rejects.toMatchObject({ code: 'NOT_FOUND', message: 'Nie znaleziono roweru.' });
    await expect(s.reportIssue(CLIENT, { bicycleId: 'bic_road', componentId: 'chain', kind: 'WEAR', description: 'Głośno pracuje' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('korekta tworzy nową wersję i zachowuje poprzednią', async () => {
    const first = await s.createComponentServiceEntry(TECH, entry());
    await s.correctServiceEntry(TECH, { entryId: first.id, reason: 'Zła diagnoza', changes: { statusAfter: 'ATTENTION' } });
    const [h] = await s.getComponentHistory(TECH, 'bic_mtb', 'cassette');
    expect(h).toMatchObject({ revision: 2, statusAfter: 'ATTENTION', correctionReason: 'Zła diagnoza', supersedesId: first.id });
    expect(h!.previousVersions.map((v) => v.statusAfter)).toEqual(['REPLACED']);
    expect((await s.getComponentDetails(TECH, 'bic_mtb', 'cassette')).component.status).toBe('ATTENTION');
    await expect(s.correctServiceEntry(TECH, { entryId: first.id, reason: 'Druga korekta', changes: { mileage: 2950 } })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect((await store.find('audit', { action: 'entry.correct' })).length).toBe(1);
  });

  it('korekta przebiegu cofa przebieg roweru, który z niej pochodził', async () => {
    const first = await s.createComponentServiceEntry(TECH, entry({ mileage: 29000 }));
    await s.correctServiceEntry(TECH, { entryId: first.id, reason: 'Literówka w przebiegu', changes: { mileage: 2900 } });
    expect((await store.get('bicycles', 'bic_mtb'))!.mileage).toBe(2900);
  });

  it('starszy wpis nie cofa statusu ani danych montażowych', async () => {
    await s.createComponentServiceEntry(TECH, entry({ componentId: 'chain', serviceDate: '2026-04-10', mileage: 1300, statusAfter: 'GOOD', serviceType: 'CLEANING', replacedParts: [] }));
    const d = await s.getComponentDetails(TECH, 'bic_mtb', 'chain');
    expect(d.component.status).toBe('REPLACED');
    expect(d.lastServiceDate).toBe('2026-05-20');
  });

  it('odrzuca błędne dane i niczego nie zapisuje', async () => {
    const before = (await store.find('history', {})).length;
    const bad: [Partial<Parameters<typeof entry>[0]>, string][] = [[{ mileage: 100 }, 'mileage'], [{ serviceDate: '2027-02-01' }, 'serviceDate'], [{ serviceOrderId: 'ord_rd1' }, 'serviceOrderId'], [{ replacedParts: [] }, 'replacedParts'], [{ approved: false as never }, 'approved'], [{ cost: -5 }, 'cost']];
    for (const [patch, field] of bad) await expect(s.createComponentServiceEntry(TECH, entry(patch)), field).rejects.toMatchObject({ code: 'INVALID', fields: { [field]: expect.any(String) } });
    // Zgłoszenie z innej części jest sprawdzane na końcu, więc cała transakcja musi się cofnąć.
    const [issue] = await store.find('issues', {});
    await expect(s.createComponentServiceEntry(TECH, entry({ resolvedIssueIds: [issue!.id] }))).rejects.toMatchObject({ code: 'INVALID' });
    expect(await store.find('history', {})).toHaveLength(before);
    expect((await store.get('bicycles', 'bic_mtb'))!.mileage).toBe(2810);
  });

  it('zmiana statusu zostaje w historii i nie liczy się jako usługa', async () => {
    await s.updateComponentStatus(TECH, { bicycleId: 'bic_mtb', componentId: 'cassette', status: 'REPAIR', reason: 'Pęknięta koronka' });
    const d = await s.getComponentDetails(CLIENT, 'bic_mtb', 'cassette');
    expect(d.component.status).toBe('REPAIR');
    expect(d.lastServiceDate).toBe('2026-12-12');
    expect((await s.getComponentHistory(CLIENT, 'bic_mtb', 'cassette'))[0]).toMatchObject({ serviceType: 'STATUS_CHANGE', description: 'Pęknięta koronka', technicianName: TECH.name });
  });

  it('zgłoszenie klienta nie zmienia statusu, a wpis serwisanta je zamyka', async () => {
    const issue = await s.reportIssue(CLIENT, { bicycleId: 'bic_mtb', componentId: 'cassette', kind: 'NOISE', description: 'Trzeszczy na podjeździe' });
    expect((await s.getComponentDetails(CLIENT, 'bic_mtb', 'cassette')).component.status).toBe('WORN');
    const e = await s.createComponentServiceEntry(TECH, entry({ resolvedIssueIds: [issue.id] }));
    expect(await store.get('issues', issue.id)).toMatchObject({ status: 'RESOLVED', resolvedByEntryId: e.id });
  });

  it('zapisuje zdjęcie z powiązaniami i odrzuca plik udający obraz', async () => {
    const e = await s.createComponentServiceEntry(TECH, entry());
    const base = { bicycleId: 'bic_mtb', componentId: 'cassette', serviceOrderId: 'ord_mtb5', historyEntryId: e.id, category: 'AFTER', description: 'Po montażu', image: PNG, thumbnail: PNG };
    const p = await s.uploadComponentPhoto(TECH, base);
    expect(p).toMatchObject({ authorName: TECH.name, historyEntryId: e.id });
    expect((await s.getComponentHistory(CLIENT, 'bic_mtb', 'cassette'))[0]!.photos.map((x) => x.id)).toEqual([p.id]);
    await expect(s.assertPhotoAccess({ ...CLIENT, customerId: 'cus_piotr' }, p.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(s.uploadComponentPhoto(TECH, { ...base, image: `data:image/png;base64,${btoa('<script>alert(1)</script>')}` })).rejects.toMatchObject({ code: 'INVALID' });
    await expect(s.uploadComponentPhoto(TECH, { ...base, componentId: 'chain' })).rejects.toMatchObject({ code: 'INVALID' });
  });

  it('niepełne dane nie psują odczytu', async () => {
    const d = await s.getComponentDetails(TECH, 'bic_nomodel', 'saddle');
    expect(d).toMatchObject({ component: { status: 'UNKNOWN', manufacturer: null }, lastServiceDate: null, nextInspection: null, mileageAtLastEntry: null });
    expect(await s.getBicycleModel(TECH, 'bic_nomodel')).toEqual({ bicycleId: 'bic_nomodel', model3DId: null, manifestUrl: null, ownModelUrl: null });
    await expect(s.getComponentDetails(TECH, 'bic_nomodel', 'motor')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(s.getComponentDetails(TECH, 'bic_nomodel', "x' or 1=1")).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('zabezpieczenia w bazie', () => {
  it('historia i dziennik nie pozwalają na zmianę, usunięcie ani drugą wersję tego samego wpisu', async () => {
    const db = await openDb();
    for (const sql of ["update bike_service.history set description = 'x'", 'delete from bike_service.history', 'truncate bike_service.audit cascade', 'delete from bike_service.audit'])
      await expect(db.query(sql), sql).rejects.toThrow(/tylko nowe wiersze/);
  });
  it('rola bez uprawnień właściciela nie odczyta danych nawet po nadaniu GRANT', async () => {
    const db = await openDb();
    await db.exec('create role anon; grant usage on schema bike_service to anon; grant select on all tables in schema bike_service to anon; set role anon;');
    for (const t of ['history', 'users', 'bicycles', 'audit', 'photos']) expect((await db.query(`select * from bike_service.${t}`)).rows).toHaveLength(0);
  });
  it('po konflikcie zapisu powtarza transakcję', async () => {
    let calls = 0;
    const store = new PostgresStore({ query: async () => [], begin: async (work) => { if (++calls < 3) throw Object.assign(new Error('x'), { code: '40001' }); return work({ query: async () => [], begin: null as never }); } });
    expect(await store.transaction(async () => 'ok')).toBe('ok');
    expect(calls).toBe(3);
  });
});
