/**
 * Własne dane w wersji bez serwera. Każdy zapis to jeden wpis dziennika ze zmienionymi wierszami,
 * więc zapisuje się cały albo wcale. Stan powstaje przez odtworzenie wpisów po kolei.
 */
import { ServiceError } from '../backend/errors';
import { MemoryStore, type AnyRow, type Snapshot, type Store, type TableName } from '../backend/store';

export interface Changes { put: Partial<Record<TableName, AnyRow[]>>; removed: Partial<Record<TableName, string[]>> }
export interface Commit { seq: number; id: string; at: string; changes: Changes }
export interface Journal {
  /** Wpisy od podanego numeru włącznie, po kolei. */
  read(from: number): Promise<Commit[]>;
  /** Tylko jedno urządzenie naraz sprawdza nowe wpisy i dopisuje swój. */
  exclusive<R>(work: () => Promise<R>): Promise<R>;
  append(commit: Commit): Promise<void>;
  /** Usuwa wszystkie wpisy, od najnowszego, żeby przerwane usuwanie zostawiło spójny stan. */
  clear(): Promise<void>;
}

/** Sesje i próby logowania należą do otwartej karty, a nie do danych firmy. */
const LOCAL: ReadonlySet<string> = new Set(['sessions', 'loginAttempts']);

export class JournalStore extends MemoryStore {
  private head: Pick<Commit, 'seq' | 'id'> = { seq: 0, id: '' };
  private base: typeof this.tables;
  private constructor(base: Snapshot, private journal: Journal) { super(base); this.base = this.copy(); }

  static async open(base: Snapshot, journal: Journal) {
    const store = new JournalStore(base, journal);
    await store.pull();
    return store;
  }

  /** Pobiera zapisy z innych urządzeń. Zwraca true, gdy coś się zmieniło. */
  sync(): Promise<boolean> { return this.enqueue(() => this.pull()); }

  /** Czyści dziennik i wraca do pustej bazy. */
  reset(): Promise<void> {
    return this.enqueue(async () => { await this.journal.exclusive(() => this.journal.clear()); this.rewind(); });
  }

  override transaction<R>(work: (tx: Store) => Promise<R>): Promise<R> {
    return this.enqueue(async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const before = this.copy();
        try {
          const result = await work(this);
          const changes = this.diff(before);
          if (!changes) return result;
          const stale = await this.journal.exclusive(async () => {
            const news = await this.news();
            if (news.reset || news.commits.length) return news;
            const commit: Commit = { seq: this.head.seq + 1, id: crypto.randomUUID(), at: new Date().toISOString(), changes };
            await this.journal.append(commit);
            this.head = commit;
            return null;
          });
          if (!stale) return result;
          // Inne urządzenie zapisało coś wcześniej: liczymy zmianę od nowa na aktualnych danych.
          this.tables = before;
          this.apply(stale);
        } catch (e) { this.tables = before; throw e; }
      }
      throw new ServiceError('CONFLICT', 'Dane zmieniają się teraz na innym urządzeniu. Spróbuj ponownie za chwilę.');
    });
  }

  private async news() {
    const commits = await this.journal.read(this.head.seq || 1);
    if (!this.head.seq) return { reset: false, commits };
    // Brak naszego ostatniego wpisu oznacza, że dane usunięto na innym urządzeniu.
    if (commits[0]?.id === this.head.id) return { reset: false, commits: commits.slice(1) };
    return { reset: true, commits: await this.journal.read(1) };
  }
  private async pull() { const news = await this.news(); this.apply(news); return news.reset || news.commits.length > 0; }
  private rewind() {
    const local = Object.fromEntries([...LOCAL].map((t) => [t, this.tables[t as TableName]]));
    this.tables = { ...(Object.fromEntries(Object.entries(this.base).map(([t, m]) => [t, new Map(m)])) as typeof this.tables), ...local };
    this.head = { seq: 0, id: '' };
  }
  private apply({ reset, commits }: { reset: boolean; commits: Commit[] }) {
    if (reset) this.rewind();
    for (const c of commits) {
      if (c.seq !== this.head.seq + 1) throw new ServiceError('UNAVAILABLE', 'Zapisane dane są niekompletne. Nic nie zostało zmienione. Odśwież stronę.');
      for (const [t, rows] of Object.entries(c.changes.put)) for (const r of rows!) this.tables[t as TableName]?.set(r.id, structuredClone(r));
      for (const [t, ids] of Object.entries(c.changes.removed)) for (const id of ids!) this.tables[t as TableName]?.delete(id);
      this.head = { seq: c.seq, id: c.id };
    }
  }
  private diff(before: typeof this.tables): Changes | null {
    const changes: Changes = { put: {}, removed: {} };
    for (const [name, now] of Object.entries(this.tables)) {
      if (LOCAL.has(name)) continue;
      const t = name as TableName, old = before[t];
      const put = [...now.values()].filter((r) => old.get(r.id) !== r), removed = [...old.keys()].filter((id) => !now.has(id));
      if (put.length) changes.put[t] = put;
      if (removed.length) changes.removed[t] = removed;
    }
    return Object.keys(changes.put).length || Object.keys(changes.removed).length ? changes : null;
  }
}

/** Dziennik w pamięci: do testów i na wypadek, gdy przeglądarka blokuje zapis. */
export function memoryJournal(): Journal {
  let log: Commit[] = [];
  return {
    read: async (from) => structuredClone(log.filter((c) => c.seq >= from)),
    exclusive: (work) => work(),
    async append(c) { log.push(structuredClone(c)); },
    async clear() { log = []; },
  };
}
