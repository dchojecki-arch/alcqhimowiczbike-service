import { describe, expect, it, vi } from 'vitest';
import { createAuth } from '../src/backend/auth';
import { emptySnapshot } from '../src/backend/store';
import { buildDemoSnapshot } from '../src/data/demo';
import { CLIENT, entry, modelData, NOW, serviceOn, TECH } from '../src/test/fixtures';
import { fakeBase44, type FakeOptions } from './fake';
import { privatePhotos } from './server';
import { Base44Store } from './store';

const demo = async (o?: FakeOptions) => fakeBase44(await buildDemoSnapshot([], NOW), o);
const customer = (id: string) => ({ id, number: `KL-${id}`, name: id, phone: null, email: null });

describe('baza Base44', () => {
  it('równoległe zapisy z kilku serwerów wykonują się po kolei', async () => {
    const { store, entities } = await fakeBase44(emptySnapshot(), { latency: 3 });
    await store.insert('loginAttempts', { id: 'x', failures: 0, lastAt: '' });
    await Promise.all(Array.from({ length: 8 }, () => new Base44Store(entities).transaction(async (tx) => { const r = (await tx.get('loginAttempts', 'x'))!; await tx.update('loginAttempts', 'x', { failures: r.failures + 1 }); })));
    expect((await store.get('loginAttempts', 'x'))!.failures).toBe(8);
  }, 20_000);

  it('błąd reguł niczego nie zapisuje, a transakcja widzi własne zmiany', async () => {
    const { store, tables } = await fakeBase44({ ...emptySnapshot(), customers: [customer('a')] });
    await expect(store.transaction(async (tx) => {
      await tx.insert('customers', customer('b'));
      await tx.update('customers', 'a', { name: 'Zmiana' });
      expect((await tx.find('customers', { name: 'Zmiana' })).map((c) => c.id)).toEqual(['a']);
      expect(await tx.find('customers', { name: 'a' })).toEqual([]);
      expect(await tx.find('customers', {})).toHaveLength(2);
      throw new Error('stop');
    })).rejects.toThrow('stop');
    expect(await store.find('customers', {})).toEqual([customer('a')]);
    expect(tables.WriteLock![0]).toMatchObject({ token: '', expiresAt: 0, journal: '' });
  });

  it('przerwany zapis dokańcza następny i nie tworzy duplikatów', async () => {
    let broken = true;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { store, tables } = await demo({ fail: (e, m) => broken && ((e === 'Notification' && m === 'bulkCreate') || (e === 'Bicycle' && m === 'updateMany')) });
    const before = tables.ServiceEntry!.length;
    await expect(serviceOn(store).createComponentServiceEntry(TECH, entry())).rejects.toMatchObject({ code: 'CONFLICT' });
    expect((await store.get('bicycles', 'bic_mtb'))!.mileage).not.toBe(2900);
    broken = false;
    await serviceOn(store).reportIssue(TECH, { bicycleId: 'bic_mtb', componentId: 'chain', kind: 'NOISE', description: 'Głośno pracuje' });
    expect((await store.get('bicycles', 'bic_mtb'))!.mileage).toBe(2900);
    expect(tables.ServiceEntry!).toHaveLength(before + 1);
    for (const rows of Object.values(tables)) expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
    log.mockRestore();
  });

  it('cyfrowy paszport: zamówienie, wpłata i dokument na encjach Base44', async () => {
    const { store, tables } = await demo();
    const s = serviceOn(store), order = (user: typeof TECH, action: string) => s.changePassportOrder(user, { bicycleId: 'bic_mtb', action });
    await order(CLIENT, 'REQUEST');
    await expect(s.getPassportDocument(CLIENT, 'bic_mtb')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await order(TECH, 'PAY');
    expect(tables.PassportOrder!.find((r) => r.key === 'bic_mtb')).toMatchObject({ status: 'PAID', price: 8900 });
    expect((await s.getPassportDocument(CLIENT, 'bic_mtb')).bicycle.model).toBe('Trail 29');
  });

  it('rower w 3D: zamówienie, wpłata i plik modelu w prywatnym magazynie', async () => {
    const { store, tables, entities } = await demo();
    const stored = new Map<string, File>(), glb = await modelData();
    const files = privatePhotos(entities, { UploadPrivateFile: async ({ file }) => { stored.set('private/1', file); return { file_uri: 'private/1' }; }, CreateFileSignedUrl: async ({ file_uri }) => ({ signed_url: file_uri }) }, async (uri) => new Response(stored.get(String(uri))));
    const s = serviceOn(store, undefined, files);
    await s.changeModelOrder(CLIENT, { bicycleId: 'bic_mtb', action: 'REQUEST' });
    await s.changeModelOrder(TECH, { bicycleId: 'bic_mtb', action: 'PAY' });
    await s.uploadModel(TECH, { bicycleId: 'bic_mtb', file: glb });
    const url = (await s.getBicycleModel(CLIENT, 'bic_mtb')).ownModelUrl!, id = url.split('/').at(-1)!;
    expect(url).toBe(`/api/public-routes/serwis/models/bic_mtb/${id}`);
    expect(tables.ModelOrder!.find((r) => r.key === 'bic_mtb')).toMatchObject({ status: 'PAID', price: 4900, modelUrl: url });
    expect(stored.get('private/1')!.name).toBe(`${id}.glb`);
    expect(Buffer.from((await files.readModel(id))!).toString('base64')).toBe(glb.split(',')[1]);
    await s.changeModelOrder(TECH, { bicycleId: 'bic_mtb', action: 'CANCEL' });
    await expect(s.assertModelAccess(CLIENT, 'bic_mtb', id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('porzucona blokada wygasa, a spóźniony zapis zostaje odrzucony', async () => {
    let time = 1_000_000;
    const { entities, tables } = await fakeBase44({ ...emptySnapshot(), customers: [customer('a')] });
    const slow = new Base44Store(entities, () => time), other = new Base44Store(entities, () => time);
    await expect(slow.transaction(async (tx) => {
      time += 61_000;
      await other.transaction((t) => t.update('customers', 'a', { name: 'Pierwszy' }));
      await tx.update('customers', 'a', { name: 'Spóźniony' });
    })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(tables.Customer![0]!.name).toBe('Pierwszy');
  });

  it('równoległe odczyty tej samej tabeli idą jednym zapytaniem', async () => {
    const { store, calls } = await demo();
    const start = calls();
    expect((await serviceOn(store).listBicycles(TECH)).every((b) => b.customerName)).toBe(true);
    expect(calls() - start).toBe(2);
  });

  it('logowanie działa, a limit prób obowiązuje także przy równoległym zgadywaniu', async () => {
    const { store } = await demo({ latency: 1 });
    const auth = createAuth({ store, now: () => NOW });
    const results = await Promise.allSettled(Array.from({ length: 7 }, () => auth.login({ login: 'KL-100001', password: 'zle' })));
    expect(results.filter((r) => r.status === 'rejected' && r.reason.code === 'RATE_LIMITED')).toHaveLength(2);
  }, 20_000);
});
