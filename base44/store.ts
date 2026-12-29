import { COLUMNS, type Kind } from '../src/backend/columns';
import { ServiceError } from '../src/backend/errors';
import { APPEND_ONLY, type Store, type TableName, type Tables } from '../src/backend/store';
import { ENTITY, field } from './entities';

type Raw = Record<string, unknown>;
/** Część SDK Base44, z której korzysta baza. */
export interface EntityApi {
  filter(query: Raw, options: { limit: number; cursor?: string | null }): Promise<{ items: Raw[]; next_cursor: string | null }>;
  bulkCreate(rows: Raw[]): Promise<unknown>;
  updateMany(query: Raw, change: { $set: Raw }): Promise<{ updated: number }>;
  deleteMany(query: Raw): Promise<unknown>;
}
export type Entities = Record<string, EntityApi>;

const PAGE = 1000, IN_LIMIT = 100, CREATE_LIMIT = 200, PARALLEL = 6;
/** Blokada żyje minutę. Zapis, który nie zdążył się zatwierdzić w tym czasie, przepada w całości. */
const LEASE_MS = 60_000, COMMIT_RESERVE_MS = 25_000, WAIT_MS = 15_000;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Op = { t: TableName; op: 'insert'; rows: Raw[] } | { t: TableName; op: 'update'; key: string; set: Raw } | { t: TableName; op: 'delete'; key: string };

function pack(table: TableName, row: object): Raw {
  const kinds = COLUMNS[table] as Record<string, Kind>;
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined).map(([k, v]) => {
    const kind = kinds[k];
    if (!kind) throw new Error(`Nieznana kolumna ${table}.${k}`);
    return [field(k), kind === 'json' ? JSON.stringify(v) : v];
  }));
}
function unpack<T extends TableName>(table: T, raw: Raw): Tables[T] {
  return Object.fromEntries(Object.entries(COLUMNS[table] as Record<string, Kind>).map(([k, kind]) => {
    const v = raw[field(k)] ?? null;
    return [k, kind === 'json' && typeof v === 'string' ? JSON.parse(v) : v];
  })) as unknown as Tables[T];
}
type Row = { id: string } & Raw;
const matches = (row: Row, where: object) => Object.entries(where).every(([k, v]) => v === undefined || row[k] === v);

interface Waiting { id: string; resolve(row: unknown): void; reject(e: unknown): void }
const chunks = <T>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, n) => list.slice(n * size, (n + 1) * size));

/** Wspólny odczyt. Równoległe `get` z jednej tabeli idą jednym zapytaniem, bo każde zapytanie to osobne wywołanie sieciowe. */
class Reader {
  private waiting = new Map<TableName, Waiting[]>();
  constructor(readonly entities: Entities) {}

  async all(table: TableName, query: Raw): Promise<Raw[]> {
    const out = new Map<string, Raw>();
    let cursor: string | null = null;
    do {
      const page = await this.entities[ENTITY[table]]!.filter(query, { limit: PAGE, ...(cursor ? { cursor } : {}) });
      for (const r of page.items) if (!out.has(String(r.key))) out.set(String(r.key), r);
      cursor = page.next_cursor;
    } while (cursor);
    return [...out.values()];
  }
  get<T extends TableName>(table: T, id: string): Promise<Tables[T] | undefined> {
    return new Promise<unknown>((resolve, reject) => {
      const open = this.waiting.get(table);
      if (open) { open.push({ id, resolve, reject }); return; }
      const batch: Waiting[] = [{ id, resolve, reject }];
      this.waiting.set(table, batch);
      setTimeout(() => { this.waiting.delete(table); void this.flush(table, batch); }, 0);
    }) as Promise<Tables[T] | undefined>;
  }
  private async flush(table: TableName, batch: Waiting[]) {
    try {
      const ids = [...new Set(batch.map((w) => w.id))], rows = new Map<string, Raw>();
      await Promise.all(chunks(ids, IN_LIMIT).map(async (part) => { for (const r of await this.all(table, { key: part.length === 1 ? part[0] : { $in: part } })) rows.set(String(r.key), r); }));
      for (const w of batch) { const r = rows.get(w.id); w.resolve(r && unpack(table, r)); }
    } catch (e) { for (const w of batch) w.reject(e); }
  }
  async find<T extends TableName>(table: T, where: Partial<Tables[T]>): Promise<Tables[T][]> {
    return (await this.all(table, pack(table, where))).map((r) => unpack(table, r)).sort((a, b) => (a.id < b.id ? -1 : 1));
  }
}

/** Zapisy czekają w pamięci do końca transakcji, a odczyty już je widzą. */
class Transaction implements Store {
  private touched = new Map<TableName, Map<string, { row: Row | null; isNew: boolean; set: Raw }>>();
  constructor(private reader: Reader) {}

  private of(table: TableName) { let m = this.touched.get(table); if (!m) this.touched.set(table, (m = new Map())); return m; }
  async get<T extends TableName>(table: T, id: string): Promise<Tables[T] | undefined> {
    const own = this.of(table).get(id);
    return own ? (structuredClone(own.row) as unknown as Tables[T]) ?? undefined : this.reader.get(table, id);
  }
  async find<T extends TableName>(table: T, where: Partial<Tables[T]>): Promise<Tables[T][]> {
    const own = this.of(table);
    const stored = (await this.reader.find(table, where)).filter((r) => !own.has(r.id));
    const changed = [...own.values()].flatMap(({ row }) => (row && matches(row, where) ? [structuredClone(row) as unknown as Tables[T]] : []));
    return [...stored, ...changed];
  }
  async insert<T extends TableName>(table: T, row: Tables[T]) {
    if (this.of(table).get(row.id)?.row) throw new Error(`Duplikat klucza ${table}/${row.id}`);
    this.of(table).set(row.id, { row: structuredClone(row) as unknown as Row, isNew: true, set: {} });
  }
  async update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>) {
    if (APPEND_ONLY.has(table)) throw new Error(`Tabela ${table} przyjmuje tylko nowe wiersze`);
    const own = this.of(table).get(id);
    const row = own ? own.row : ((await this.reader.get(table, id)) as unknown as Row | undefined);
    if (!row) throw new Error(`Brak wiersza ${table}/${id}`);
    const { id: _id, ...facts } = structuredClone(patch) as Raw;
    this.of(table).set(id, { row: { ...row, ...facts }, isNew: own?.isNew ?? false, set: { ...own?.set, ...facts } });
  }
  async removeComponent(id: string) {
    const own = this.of('components');
    if (own.get(id)?.isNew) own.delete(id); else own.set(id, { row: null, isNew: false, set: {} });
  }
  transaction<R>(work: (tx: Store) => Promise<R>): Promise<R> { return work(this); }

  operations(): Op[] {
    return [...this.touched].flatMap(([t, rows]): Op[] => {
      const all = [...rows], fresh = all.filter(([, x]) => x.isNew && x.row).map(([, x]) => pack(t, x.row!));
      const changes = all.filter(([, x]) => !x.isNew).map(([key, x]): Op => (x.row ? { t, op: 'update', key, set: pack(t, x.set) } : { t, op: 'delete', key }));
      return [...(fresh.length ? [{ t, op: 'insert' as const, rows: fresh }] : []), ...changes];
    });
  }
}

/**
 * Baza Base44 nie ma transakcji, więc zapewnia je ta klasa. Zapisy wykonują się kolejno pod blokadą, a komplet zmian
 * trafia najpierw jednym zapisem do dziennika w rekordzie blokady. Jeżeli serwer przerwie pracę w połowie,
 * następny zapis dokończy zmiany z dziennika. Dane są więc zapisane w całości albo wcale.
 */
export class Base44Store implements Store {
  private reader: Reader;
  constructor(private entities: Entities, private now: () => number = Date.now) { this.reader = new Reader(entities); }

  get<T extends TableName>(table: T, id: string) { return this.reader.get(table, id); }
  find<T extends TableName>(table: T, where: Partial<Tables[T]>) { return this.reader.find(table, where); }
  async insert<T extends TableName>(table: T, row: Tables[T]) { await this.entities[ENTITY[table]]!.bulkCreate([pack(table, row)]); }
  async update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>) {
    if (APPEND_ONLY.has(table)) throw new Error(`Tabela ${table} przyjmuje tylko nowe wiersze`);
    const r = await this.entities[ENTITY[table]]!.updateMany({ key: id }, { $set: pack(table, patch) });
    if (!r.updated) throw new Error(`Brak wiersza ${table}/${id}`);
  }
  async removeComponent(id: string) { await this.entities[ENTITY.components]!.deleteMany({ key: id }); }

  async transaction<R>(work: (tx: Store) => Promise<R>, scope: 'login' | 'store' = 'store'): Promise<R> {
    const lock = await this.acquire(scope);
    const release = (journal?: string) => this.setLock(lock, { token: '', expiresAt: 0, ...(journal === undefined ? {} : { journal }) });
    let result: R, ops: Op[];
    try {
      const tx = new Transaction(this.reader);
      result = await work(tx);
      ops = tx.operations();
      // Reszta czasu musi wystarczyć na wykonanie zmian, zanim ktoś inny przejmie blokadę.
      if (ops.length && this.now() > lock.expiresAt - COMMIT_RESERVE_MS) throw late();
      // Zmiana jednego rekordu sama w sobie jest niepodzielna i nie potrzebuje dziennika.
      const single = ops.length === 1 && (ops[0]!.op !== 'insert' || ops[0]!.rows.length === 1);
      if (single) { await this.apply(ops); ops = []; }
      else if (ops.length && !(await this.setLock(lock, { journal: JSON.stringify(ops) }))) throw late();
    } catch (e) {
      // Pusty dziennik odwołuje także zapis, którego potwierdzenie zgubiła sieć.
      await release('').catch(() => false);
      throw e;
    }
    // Od tej chwili zapis jest postanowiony. Gdy się nie uda, dziennik zostaje, a zmiany dokończy następny zapis.
    if (ops.length) try {
      for (let attempt = 0; ; attempt++) {
        try { await this.apply(ops, attempt > 0); break; }
        catch (e) { if (attempt >= 2) throw e; await pause(200 * 2 ** attempt); }
      }
    } catch (e) {
      console.error('Zapis czeka w dzienniku', e);
      await release().catch(() => false);
      throw new ServiceError('CONFLICT', 'Zapis jeszcze trwa. Odśwież widok za chwilę, zanim zapiszesz to ponownie.');
    }
    await release('').catch(() => false);
    return result;
  }

  /** Zmienia rekord blokady tylko wtedy, gdy nadal należy do nas. */
  private async setLock(lock: Lock, set: Raw) { return (await this.entities.WriteLock!.updateMany({ key: lock.scope, token: lock.token }, { $set: set })).updated > 0; }

  private async acquire(scope: string): Promise<Lock> {
    const locks = this.entities.WriteLock!, deadline = this.now() + WAIT_MS;
    for (let attempt = 0; ; attempt++) {
      const lock: Lock = { scope, token: crypto.randomUUID(), expiresAt: this.now() + LEASE_MS };
      const { updated } = await locks.updateMany({ key: scope, expiresAt: { $lt: this.now() } }, { $set: { token: lock.token, expiresAt: lock.expiresAt } });
      const { items } = updated || attempt === 0 ? await locks.filter({ key: scope }, { limit: 10 }) : { items: [{}] as Raw[] };
      if (updated && items.every((r) => r.token === lock.token)) {
        const journal = items.map((r) => r.journal).find(Boolean);
        if (journal) {
          try { await this.apply(JSON.parse(String(journal)) as Op[], true); await this.setLock(lock, { journal: '' }); }
          catch (e) { await this.setLock(lock, { token: '', expiresAt: 0 }).catch(() => false); throw e; }
        }
        return lock;
      }
      if (!items.length) { await locks.bulkCreate([{ key: scope, token: '', expiresAt: 0, journal: '' }]); continue; }
      if (this.now() > deadline) throw new ServiceError('CONFLICT', 'Ktoś właśnie zapisuje zmiany. Spróbuj ponownie za chwilę.');
      await pause(60 + Math.random() * 120 * Math.min(attempt + 1, 4));
    }
  }

  /** `replay` pozwala powtórzyć zmiany, które mogły się już częściowo wykonać. */
  private async apply(ops: Op[], replay = false) {
    const work = ops.flatMap((o): (() => Promise<unknown>)[] => {
      const e = this.entities[ENTITY[o.t]]!;
      if (o.op === 'delete') return [() => e.deleteMany({ key: o.key })];
      if (o.op === 'update') return [async () => { if (!(await e.updateMany({ key: o.key }, { $set: o.set })).updated) throw new Error(`Brak wiersza ${o.t}/${o.key}`); }];
      return chunks(o.rows, CREATE_LIMIT).map((rows) => async () => {
        const known = new Set(replay ? (await this.reader.all(o.t, { key: { $in: rows.map((r) => r.key) } })).map((r) => r.key) : []);
        const missing = rows.filter((r) => !known.has(r.key));
        if (missing.length) await e.bulkCreate(missing);
      });
    });
    const next = work[Symbol.iterator]();
    await Promise.all(Array.from({ length: Math.min(PARALLEL, work.length) }, async () => { for (const run of next) await run(); }));
  }
}
interface Lock { scope: string; token: string; expiresAt: number }
const late = () => new ServiceError('CONFLICT', 'Zapis trwał za długo i został cofnięty. Spróbuj ponownie.');
