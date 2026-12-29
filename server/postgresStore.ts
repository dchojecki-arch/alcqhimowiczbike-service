import { ServiceError } from '../src/backend/errors';
import type { Snapshot, Store, TableName, Tables } from '../src/backend/store';

export interface SqlClient {
  query(sql: string, params: unknown[]): Promise<Record<string, unknown>[]>;
  /** Transakcja w izolacji SERIALIZABLE. */
  begin<R>(work: (tx: SqlClient) => Promise<R>): Promise<R>;
}

type Kind = 'text' | 'date' | 'time' | 'json';
type Columns<T> = { [K in keyof T]-?: Kind };
/** Jawna lista kolumn. Nazwy nigdy nie pochodzą z danych wejściowych. */
const COLUMNS: { [T in TableName]: Columns<Tables[T]> } = {
  users: { id: 'text', name: 'text', role: 'text', customerId: 'text' },
  customers: { id: 'text', number: 'text', name: 'text', phone: 'text', email: 'text' },
  bicycles: { id: 'text', customerId: 'text', number: 'text', brand: 'text', model: 'text', type: 'text', serialNumber: 'text', frameNumber: 'text', year: 'text', mileage: 'text', model3DId: 'text' },
  components: { id: 'text', bicycleId: 'text', componentRegistryId: 'text', manufacturer: 'text', model: 'text', catalogNumber: 'text', serialNumber: 'text', installationDate: 'date', mileageAtInstallation: 'text', status: 'text', specifications: 'json' },
  orders: { id: 'text', bicycleId: 'text', number: 'text', title: 'text', openedAt: 'date', status: 'text' },
  history: {
    id: 'text', bicycleId: 'text', componentId: 'text', serviceOrderId: 'text', serviceDate: 'date', serviceType: 'text', description: 'text', mileage: 'text', statusAfter: 'text', cost: 'text', replacedParts: 'json',
    technicianId: 'text', technicianName: 'text', statusBefore: 'text', documentUrl: 'text', approvedAt: 'time', createdAt: 'time', revision: 'text', supersedesId: 'text', correctionReason: 'text',
  },
  photos: { id: 'text', bicycleId: 'text', componentId: 'text', serviceOrderId: 'text', historyEntryId: 'text', imageUrl: 'text', thumbnailUrl: 'text', category: 'text', description: 'text', createdAt: 'time', authorId: 'text', authorName: 'text' },
  recommendations: { id: 'text', bicycleId: 'text', componentId: 'text', recommendation: 'text', dueDate: 'date', dueMileage: 'text', priority: 'text', status: 'text', sourceEntryId: 'text', createdAt: 'time' },
  issues: { id: 'text', bicycleId: 'text', componentId: 'text', kind: 'text', description: 'text', status: 'text', reportedById: 'text', reportedByName: 'text', createdAt: 'time', resolvedByEntryId: 'text' },
  audit: { id: 'text', at: 'time', actorId: 'text', action: 'text', entity: 'text', entityId: 'text', detail: 'text' },
  estimates: {
    id: 'text', bicycleId: 'text', number: 'text', status: 'text', diagnosis: 'text', items: 'json', validUntil: 'date', revision: 'text', serviceOrderId: 'text', technicianId: 'text', technicianName: 'text',
    createdAt: 'time', sentAt: 'time', decidedAt: 'time', decisionNote: 'text', completedAt: 'time',
  },
  warranties: { id: 'text', bicycleId: 'text', title: 'text', provider: 'text', startsAt: 'date', endsAt: 'date', terms: 'text', createdAt: 'time' },
  inspections: { id: 'text', warrantyId: 'text', bicycleId: 'text', name: 'text', dueDate: 'date', dueMileage: 'text', doneAt: 'date', doneMileage: 'text', note: 'text', technicianName: 'text' },
  loyaltyEvents: { id: 'text', customerId: 'text', points: 'text', note: 'text', sourceId: 'text', createdAt: 'time' },
  notifications: { id: 'text', customerId: 'text', bicycleId: 'text', view: 'text', title: 'text', body: 'text', createdAt: 'time', readAt: 'time' },
  deliveries: { id: 'text', notificationId: 'text', customerId: 'text', channel: 'text', recipient: 'text', status: 'text', attempts: 'text', error: 'text', createdAt: 'time', updatedAt: 'time' },
  settings: { id: 'text', data: 'json' },
  appointments: { id: 'text', bicycleId: 'text', service: 'text', note: 'text', day: 'date', hour: 'text', status: 'text', reason: 'text', createdById: 'text', createdAt: 'time' },
  serviceCards: {
    id: 'text', bicycleId: 'text', number: 'text', appointmentId: 'text', serviceOrderId: 'text', status: 'text', receivedOn: 'date', promisedOn: 'date', mileage: 'text',
    request: 'text', accessories: 'text', note: 'text', tasks: 'json', technicianId: 'text', technicianName: 'text', createdAt: 'time', readyAt: 'time', releasedAt: 'time',
  },
  credentials: { id: 'text', login: 'text', passwordHash: 'text', changedAt: 'time' },
  sessions: { id: 'text', userId: 'text', expiresAt: 'time' },
  loginAttempts: { id: 'text', failures: 'text', lastAt: 'time' },
};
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

const ORDER: TableName[] = ['customers', 'users', 'bicycles', 'components', 'orders', 'history', 'photos', 'recommendations', 'issues', 'audit', 'estimates', 'warranties', 'inspections', 'loyaltyEvents', 'notifications', 'deliveries', 'settings', 'appointments', 'serviceCards', 'credentials', 'sessions', 'loginAttempts'];
/** Zapisuje komplet danych, na przykład demonstracyjnych, do pustej bazy. */
export async function importSnapshot(store: Store, snapshot: Snapshot) {
  await store.transaction(async (tx) => { for (const t of ORDER) for (const row of snapshot[t]) await tx.insert(t, row as never); });
}
