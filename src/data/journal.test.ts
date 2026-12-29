import { describe, expect, it } from 'vitest';
import { claudeJournal, type ClaudeDb } from '../app/journals';
import { createBikeService } from '../backend/bikeService';
import { emptySnapshot } from '../backend/store';
import type { User } from '../domain/entities';
import { DEFAULT_SETTINGS } from '../domain/shop';
import { JournalStore, memoryJournal, type Journal } from './journal';

const TECH: User = { id: 'usr_serwis', name: 'Serwis', role: 'technician', customerId: null };
const base = () => ({ ...emptySnapshot(), users: [TECH], settings: [{ id: 'shop', data: DEFAULT_SETTINGS }] });
async function device(journal: Journal) {
  const store = await JournalStore.open(base(), journal);
  return { store, service: createBikeService({ store, passwordIterations: 1000, resolveManifestUrl: () => null }) };
}
const bike = (customerName: string) => ({ customerId: null, customerName, customerPhone: '600100200', customerEmail: null, brand: 'KTM', model: 'Scarp', type: 'mountain-bike', year: 2024, serialNumber: null, frameNumber: null, mileage: 100, optionalParts: ['suspension_fork'] });

/** Baza Claude w pamięci: ten sam zestaw zapytań, dzierżawa i kody błędów. */
function fakeDb() {
  const docs = new Map<string, Record<string, unknown>>();
  let lease = { holder: '', until: 0 };
  const state = { fail: null as null | 'before' | 'after', cached: 0 };
  const snap = (data?: Record<string, unknown>) => ({ exists: Boolean(data), data: () => data, metadata: { fromCache: false } });
  const db: ClaudeDb = {
    doc: (path) => ({
      get: async () => snap(docs.get(path)),
      async set(d) {
        if (state.fail === 'before') throw { code: 'revoked' };
        if (JSON.stringify(d).length > 256 * 1024) throw { code: 'invalid_argument' };
        docs.set(path, structuredClone(d) as Record<string, unknown>);
        if (state.fail === 'after') throw { code: 'revoked' };
      },
      async delete() { docs.delete(path); },
      async acquire({ holder, ttlMs }) {
        if (lease.holder !== holder && lease.until > Date.now()) return { acquired: false };
        lease = { holder, until: Date.now() + ttlMs };
        return { acquired: true };
      },
    }),
    collection(path) {
      let from = 0, max = Infinity;
      const q = {
        where: (_f: string, _o: string, v: unknown) => { from = v as number; return q; }, orderBy: () => q, limit: (n: number) => { max = n; return q; },
        get: async () => {
          const fromCache = state.cached-- > 0;
          return { docs: fromCache ? [] : [...docs].filter(([k, d]) => k.startsWith(`${path}/`) && (d.seq as number) >= from).sort((a, b) => (a[1].seq as number) - (b[1].seq as number)).slice(0, max).map(([, d]) => snap(d)), metadata: { fromCache } };
        },
      };
      return q;
    },
  };
  return { db, docs, state };
}

describe('własne dane', () => {
  for (const [name, make] of [['pamięć', () => { const j = memoryJournal(); return () => j; }], ['baza Claude', () => { const { db } = fakeDb(); return () => claudeJournal(db); }]] as const)
    describe(name, () => {
      it('zaczynają się bez klientów i wracają po ponownym otwarciu', async () => {
        const open = make();
        const a = await device(open());
        expect(await a.service.listCustomers(TECH)).toEqual([]);
        const access = await a.service.createBicycle(TECH, bike('Test Pierwszy'));
        await a.service.createComponentServiceEntry(TECH, { bicycleId: access.bicycleId, componentId: 'chain', serviceOrderId: null, serviceDate: new Date().toISOString().slice(0, 10), serviceType: 'REPLACEMENT', description: 'Nowy łańcuch.', mileage: 120, statusAfter: 'REPLACED', cost: 15000, replacedParts: [{ name: 'Łańcuch', manufacturer: null, model: null, catalogNumber: null }], recommendation: null, resolvedIssueIds: [], approved: true });
        const b = await device(open());
        expect((await b.service.listCustomers(TECH)).map((c) => c.name)).toEqual(['Test Pierwszy']);
        const { sessions: _a, loginAttempts: _b, ...saved } = b.store.snapshot(), { sessions: _c, loginAttempts: _d, ...live } = a.store.snapshot();
        for (const t of Object.keys(live) as (keyof typeof live)[]) expect([...saved[t]].sort((x, y) => x.id.localeCompare(y.id))).toEqual([...live[t]].sort((x, y) => x.id.localeCompare(y.id)));
      });

      it('dwa urządzenia dopisują swoje zmiany i żadna nie ginie', async () => {
        const open = make();
        const a = await device(open()), b = await device(open());
        await a.service.createBicycle(TECH, bike('Z komputera'));
        await b.service.createBicycle(TECH, bike('Z telefonu'));
        expect(await a.store.sync()).toBe(true);
        expect(await a.store.sync()).toBe(false);
        for (const d of [a, b]) expect((await d.service.listCustomers(TECH)).map((c) => c.name).sort()).toEqual(['Z komputera', 'Z telefonu']);
      });

      it('usunięcie wszystkiego widać także na drugim urządzeniu, a nowe dane nie mieszają się ze starymi', async () => {
        const open = make();
        const a = await device(open());
        await a.service.createBicycle(TECH, bike('Stary'));
        const b = await device(open());
        await a.store.reset();
        expect(await a.service.listCustomers(TECH)).toEqual([]);
        await b.service.createBicycle(TECH, bike('Nowy'));
        expect((await b.service.listCustomers(TECH)).map((c) => c.name)).toEqual(['Nowy']);
        await a.store.sync();
        expect((await a.service.listCustomers(TECH)).map((c) => c.name)).toEqual(['Nowy']);
      });
    });

  it('nieudany zapis cofa zmianę, a zapis z utraconą odpowiedzią nie dubluje się', async () => {
    const { db, docs, state } = fakeDb();
    const a = await device(claudeJournal(db));
    state.fail = 'before';
    await expect(a.service.createBicycle(TECH, bike('Bez sieci'))).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    expect(await a.service.listCustomers(TECH)).toEqual([]);
    state.fail = 'after';
    await a.service.createBicycle(TECH, bike('Zapisany'));
    state.fail = null;
    await a.service.createBicycle(TECH, bike('Następny'));
    expect([...docs.keys()]).toEqual(['log/c00000001', 'log/c00000002']);
  });

  it('nie uznaje pustej odpowiedzi z pamięci podręcznej za pustą bazę', async () => {
    const { db, state } = fakeDb();
    await (await device(claudeJournal(db))).service.createBicycle(TECH, bike('Jest'));
    state.cached = 1;
    expect((await (await device(claudeJournal(db))).service.listCustomers(TECH)).map((c) => c.name)).toEqual(['Jest']);
  });
});
