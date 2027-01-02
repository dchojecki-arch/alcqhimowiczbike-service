import { ServiceError } from '../src/backend/errors';
import { COLUMNS, type Kind } from '../src/backend/columns';
import type { Snapshot, Store, TableName, Tables } from '../src/backend/store';

export interface SqlClient {
  query(sql: string, params: unknown[]): Promise<Record<string, unknown>[]>;
  /** Transakcja w izolacji SERIALIZABLE. */
  begin<R>(work: (tx: SqlClient) => Promise<R>): Promise<R>;
}

const column = (key: string) => (key === 'model3DId' ? 'model3d_id' : key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`));
const tableName = (t: TableName) => `bike_service.${column(t)}`;
const columnsOf = (table: TableName) => COLUMNS[table] as Record<string, Kind>;

/** Także naruszenie unikalności: przy powtórzeniu odczyt widzi już zapis, który wygrał. */
const isRetryable = (e: unknown) => ['40001', '40P01', '23505'].includes(String((e as { code?: unknown })?.code));

export class PostgresStore implements Store {
  constructor(private db: SqlClient, private inTransaction = false) {}

  private select(table: TableName) {
    // Daty i czas zamieniamy na tekst w bazie, żeby strefa czasowa serwera nie przesunęła dnia.
    const list = Object.entries(columnsOf(table)).map(([k, kind]) => {
      const c = column(k);
      return `${kind === 'date' ? `${c}::text` : kind === 'time' ? `to_char(${c} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')` : c} as "${k}"`;
    });
    return `select ${list.join(', ')} from ${tableName(table)}`;
  }
  private entries(table: TableName, row: object) {
    const cols = columnsOf(table);
    return Object.entries(row).filter(([, v]) => v !== undefined).map(([k, v]) => {
      const kind = cols[k];
      if (!kind) throw new Error(`Nieznana kolumna ${table}.${k}`);
      return { name: column(k), value: kind === 'json' ? JSON.stringify(v) : v, cast: kind === 'json' ? '::text::jsonb' : '' };
    });
  }

  async get<T extends TableName>(table: T, id: string) {
    const [row] = await this.db.query(`${this.select(table)} where id = $1`, [id]);
    return row as Tables[T] | undefined;
  }
  async find<T extends TableName>(table: T, where: Partial<Tables[T]>) {
    const c = this.entries(table, where);
    const conditions = c.map((x, i) => (x.value === null ? `${x.name} is null` : `${x.name} = $${c.slice(0, i + 1).filter((y) => y.value !== null).length}`));
    return (await this.db.query(`${this.select(table)}${c.length ? ` where ${conditions.join(' and ')}` : ''}`, c.filter((x) => x.value !== null).map((x) => x.value))) as unknown as Tables[T][];
  }
  async insert<T extends TableName>(table: T, row: Tables[T]) {
    const c = this.entries(table, row);
    await this.db.query(`insert into ${tableName(table)} (${c.map((x) => x.name).join(', ')}) values (${c.map((x, i) => `$${i + 1}${x.cast}`).join(', ')})`, c.map((x) => x.value));
  }
  async update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>) {
    const c = this.entries(table, patch);
    if (!c.length) return;
    const rows = await this.db.query(`update ${tableName(table)} set ${c.map((x, i) => `${x.name} = $${i + 2}${x.cast}`).join(', ')} where id = $1 returning id`, [id, ...c.map((x) => x.value)]);
    if (!rows.length) throw new Error(`Brak wiersza ${table}/${id}`);
  }
  async removeComponent(id: string) { await this.db.query('delete from bike_service.components where id = $1', [id]); }
  /** Dwa równoległe zapisy do tej samej części nie mogą się nadpisać: baza odrzuca jeden, a my go powtarzamy. */
  async transaction<R>(work: (tx: Store) => Promise<R>): Promise<R> {
    if (this.inTransaction) return work(this);
    for (let attempt = 0; ; attempt++) {
      try { return await this.db.begin((tx) => work(new PostgresStore(tx, true))); }
      catch (e) {
        if (!isRetryable(e)) throw e;
        if (attempt >= 4) throw new ServiceError('CONFLICT', 'Ktoś właśnie zapisał zmiany przy tym rowerze. Spróbuj ponownie.');
        await new Promise((r) => setTimeout(r, 15 * 2 ** attempt * (1 + Math.random())));
      }
    }
  }
}

const ORDER: TableName[] = ['customers', 'users', 'bicycles', 'components', 'orders', 'history', 'photos', 'recommendations', 'issues', 'audit', 'estimates', 'warranties', 'inspections', 'loyaltyEvents', 'notifications', 'deliveries', 'settings', 'appointments', 'serviceCards', 'dayMarks', 'visits', 'passports', 'models', 'credentials', 'sessions', 'loginAttempts'];
/** Zapisuje komplet danych, na przykład demonstracyjnych, do pustej bazy. */
export async function importSnapshot(store: Store, snapshot: Snapshot) {
  await store.transaction(async (tx) => { for (const t of ORDER) for (const row of snapshot[t]) await tx.insert(t, row as never); });
}
