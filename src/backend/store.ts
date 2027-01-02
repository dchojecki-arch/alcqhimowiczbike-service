import type {
  AuditRecord, Bicycle, BicycleComponent, ComponentIssue, ComponentPhoto, ComponentRecommendation, Customer, ServiceHistoryEntry, ServiceOrder, User,
} from '../domain/entities';
import type { Visit } from '../domain/stats';
import type { DayMark, Appointment, ServiceCard } from '../domain/workshop';
import type { Credential, Delivery, Estimate, LoginAttempt, LoyaltyEvent, ModelOrder, Notification, PassportOrder, SessionRow, SettingsRow, Warranty, WarrantyInspection } from '../domain/shop';

export interface Tables {
  users: User; customers: Customer; bicycles: Bicycle; components: BicycleComponent; orders: ServiceOrder;
  history: ServiceHistoryEntry; photos: ComponentPhoto; recommendations: ComponentRecommendation; issues: ComponentIssue; audit: AuditRecord;
  estimates: Estimate; warranties: Warranty; inspections: WarrantyInspection; loyaltyEvents: LoyaltyEvent; notifications: Notification; deliveries: Delivery; settings: SettingsRow; appointments: Appointment; serviceCards: ServiceCard; dayMarks: DayMark; visits: Visit; passports: PassportOrder; models: ModelOrder;
  credentials: Credential; sessions: SessionRow; loginAttempts: LoginAttempt;
}
export type TableName = keyof Tables;

/** Tabele, w których wierszy nie wolno zmieniać ani usuwać. */
export const APPEND_ONLY: ReadonlySet<TableName> = new Set(['history', 'audit', 'loyaltyEvents']);

/**
 * Port do bazy danych. Backend zna tylko ten interfejs, więc bazę (Postgres, Supabase, Base44)
 * podłącza się przez jego implementację. `transaction` musi zapisać wszystko albo nic.
 */
export interface Store {
  get<T extends TableName>(table: T, id: string): Promise<Tables[T] | undefined>;
  find<T extends TableName>(table: T, where: Partial<Tables[T]>): Promise<Tables[T][]>;
  insert<T extends TableName>(table: T, row: Tables[T]): Promise<void>;
  update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>): Promise<void>;
  /** Usuwa część roweru, który nie ma jeszcze historii. Innych danych nie usuwamy. */
  removeComponent(id: string): Promise<void>;
  /** `scope: 'login'` oznacza zapis poza danymi serwisu (licznik prób logowania, wejścia klientów), który nie musi czekać na jego pracę. */
  transaction<R>(work: (tx: Store) => Promise<R>, scope?: 'login'): Promise<R>;
}

export type Snapshot = { [T in TableName]: Tables[T][] };
export const emptySnapshot = (): Snapshot => ({ users: [], customers: [], bicycles: [], components: [], orders: [], history: [], photos: [], recommendations: [], issues: [], audit: [], estimates: [], warranties: [], inspections: [], loyaltyEvents: [], notifications: [], deliveries: [], settings: [], appointments: [], serviceCards: [], dayMarks: [], visits: [], passports: [], models: [], credentials: [], sessions: [], loginAttempts: [] });

type AnyRow = { id: string } & Record<string, unknown>;

export class MemoryStore implements Store {
  private tables: Record<TableName, Map<string, AnyRow>>;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(snapshot: Snapshot = emptySnapshot(), private onCommit?: (s: Snapshot) => Promise<void> | void) {
    this.tables = Object.fromEntries(
      Object.entries(snapshot).map(([t, rows]) => [t, new Map((rows as AnyRow[]).map((r) => [r.id, structuredClone(r)]))]),
    ) as unknown as Record<TableName, Map<string, AnyRow>>;
  }

  snapshot(): Snapshot {
    return Object.fromEntries(Object.entries(this.tables).map(([t, m]) => [t, structuredClone([...m.values()])])) as unknown as Snapshot;
  }

  async get<T extends TableName>(table: T, id: string) {
    const row = this.tables[table].get(id);
    return row && (structuredClone(row) as unknown as Tables[T]);
  }

  async find<T extends TableName>(table: T, where: Partial<Tables[T]>) {
    const conditions = Object.entries(where);
    return [...this.tables[table].values()].filter((r) => conditions.every(([k, v]) => r[k] === v)).map((r) => structuredClone(r) as unknown as Tables[T]);
  }

  async insert<T extends TableName>(table: T, row: Tables[T]) {
    if (this.tables[table].has(row.id)) throw new Error(`Duplikat klucza ${table}/${row.id}`);
    this.tables[table].set(row.id, structuredClone(row) as unknown as AnyRow);
  }

  async update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>) {
    if (APPEND_ONLY.has(table)) throw new Error(`Tabela ${table} przyjmuje tylko nowe wiersze`);
    const row = this.tables[table].get(id);
    if (!row) throw new Error(`Brak wiersza ${table}/${id}`);
    this.tables[table].set(id, { ...row, ...structuredClone(patch), id } as AnyRow);
  }

  async removeComponent(id: string) { this.tables.components.delete(id); }

  /** Transakcje wykonują się kolejno. Błąd przywraca stan sprzed transakcji. */
  transaction<R>(work: (tx: Store) => Promise<R>): Promise<R> {
    const run = this.queue.then(async () => {
      const before = Object.fromEntries(Object.entries(this.tables).map(([t, m]) => [t, new Map(m)])) as typeof this.tables;
      try {
        const result = await work(this);
        await this.onCommit?.(this.snapshot());
        return result;
      } catch (e) {
        this.tables = before;
        throw e;
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}
