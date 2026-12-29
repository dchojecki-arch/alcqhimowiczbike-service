import type { PhotoStorage } from '../backend/bikeService';
import { ServiceError } from '../backend/errors';
import type { Commit, Journal } from '../data/journal';

const failed = (text = 'Nie udało się połączyć z bazą. Sprawdź internet i spróbuj ponownie. Zmiana nie została zapisana.') => new ServiceError('UNAVAILABLE', text);
const full = () => failed('Zabrakło miejsca na dane. Zmiana nie została zapisana.');

/** Dziennik w IndexedDB: dane zostają w tej przeglądarce i nie trafiają na serwer. Null, gdy przeglądarka go blokuje. */
export async function browserJournal(name = 'bike-service-moje-dane'): Promise<Journal | null> {
  const wait = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  let db: IDBDatabase;
  try {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('log', { keyPath: 'seq' });
    db = await wait(request);
  } catch { return null; }
  /** Zapis jest pewny dopiero po zakończeniu transakcji, a nie po samym żądaniu. */
  const write = (work: (log: IDBObjectStore) => void) => new Promise<void>((ok, no) => {
    const t = db.transaction('log', 'readwrite');
    t.oncomplete = () => ok();
    t.onabort = () => no(t.error?.name === 'QuotaExceededError' ? full() : failed('Nie udało się zapisać danych w przeglądarce. Odśwież stronę i spróbuj ponownie.'));
    work(t.objectStore('log'));
  });
  return {
    read: (from) => wait<Commit[]>(db.transaction('log').objectStore('log').getAll(IDBKeyRange.lowerBound(from))),
    exclusive: async (work) => (navigator.locks ? await navigator.locks.request(name, work) : await work()),
    append: (c) => write((log) => { log.add(c); }),
    clear: () => write((log) => { log.clear(); }),
  };
}

/* ---- Baza prywatnej wersji w Claude ---- */

interface Doc { exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean } }
interface Query { where(f: string, op: string, v: unknown): Query; orderBy(f: string): Query; limit(n: number): Query; get(): Promise<{ docs: Doc[]; metadata: { fromCache: boolean } }> }
interface Ref { get(): Promise<Doc>; set(d: object): Promise<void>; delete(): Promise<void>; acquire(o: { holder: string; ttlMs: number }): Promise<{ acquired: boolean }> }
export interface ClaudeDb { doc(path: string): Ref; collection(path: string): Query }
export interface ClaudeAssets { upload(b: Blob): Promise<{ id: string }>; delete(id: string): Promise<unknown> }

const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const PAGE = 500;

/** Każdy wpis to osobny dokument, więc jeden zapis jest niepodzielny. Dzierżawa pilnuje kolejności między urządzeniami. */
export function claudeJournal(db: ClaudeDb): Journal {
  const at = (seq: number) => db.doc(`log/c${String(seq).padStart(8, '0')}`);
  const lock = db.doc('meta/lock'), holder = crypto.randomUUID();
  async function call<T>(work: () => Promise<T>): Promise<T> {
    for (let last = false; ; last = true) {
      try { return await work(); }
      catch (e) {
        const code = (e as { code?: string }).code;
        if (code === 'quota_exceeded') throw full();
        if (code === 'invalid_argument') throw failed('Ten zapis jest za duży albo nie masz prawa zmieniać tych danych.');
        if (last || (code !== 'unavailable' && code !== 'resource_exhausted')) throw failed();
        await pause(500 + Math.random() * 700);
      }
    }
  }
  /** Odpowiedź z pamięci podręcznej nie dowodzi, że czegoś nie ma, więc czekamy na potwierdzoną. */
  async function sure<T extends { metadata: { fromCache: boolean } }>(work: () => Promise<T>): Promise<T> {
    for (let i = 0; i < 4; i++) { const r = await call(work); if (!r.metadata.fromCache) return r; await pause(600 * (i + 1)); }
    throw failed('Nie udało się pobrać aktualnych danych. Sprawdź internet i spróbuj ponownie.');
  }
  async function read(from: number): Promise<Commit[]> {
    const out: Commit[] = [];
    for (;;) {
      const start = from + out.length;
      const page = await sure(() => db.collection('log').where('seq', '>=', start).orderBy('seq').limit(PAGE).get());
      out.push(...page.docs.map((d) => structuredClone(d.data()) as unknown as Commit));
      if (page.docs.length < PAGE) return out;
    }
  }
  return {
    read,
    async exclusive(work) {
      const until = Date.now() + 20_000;
      while (!(await call(() => lock.acquire({ holder, ttlMs: 15_000 }))).acquired) {
        if (Date.now() > until) throw new ServiceError('CONFLICT', 'Ktoś zapisuje teraz dane na innym urządzeniu. Spróbuj ponownie za chwilę.');
        await pause(800);
      }
      try { return await work(); }
      finally { await lock.acquire({ holder, ttlMs: 1000 }).catch(() => undefined); }
    },
    async append(c) {
      const doc = at(c.seq);
      try { await call(() => doc.set(JSON.parse(JSON.stringify(c)) as object)); }
      catch (e) {
        // Odpowiedź mogła zginąć już po zapisie.
        const saved = await doc.get().catch(() => null);
        if (saved?.data()?.id !== c.id) throw e;
      }
    },
    async clear() { for (const c of (await read(1)).reverse()) await call(() => at(c.seq).delete()); },
  };
}

/** Zdjęcia leżą poza bazą, bo dokument ma limit wielkości. */
export const claudePhotos = (ready: Promise<ClaudeAssets | null>): PhotoStorage => ({
  async save(_id, image, thumbnail) {
    const assets = await ready;
    if (!assets) throw failed('Zdjęć nie da się tu zapisać. Pozostałe dane zapisują się normalnie.');
    const put = async (url: string) => {
      const [head, body] = url.split(',') as [string, string];
      const blob = new Blob([Uint8Array.from(atob(body), (c) => c.charCodeAt(0))], { type: head.slice(5, head.indexOf(';')) });
      try { return `/_blob/${(await assets.upload(blob)).id}`; } catch { throw failed('Nie udało się zapisać zdjęcia. Spróbuj ponownie.'); }
    };
    return { imageUrl: await put(image), thumbnailUrl: await put(thumbnail) };
  },
});
