/** Namiastka encji Base44 do testów. Zachowanie sprawdzone na prawdziwym API: brak transakcji i unikalności, `updateMany` zwraca liczbę zmian. */
import type { Snapshot, TableName } from '../src/backend/store';
import { entitySchemas, ENTITY } from './entities';
import { Base44Store, type Entities } from './store';

type Raw = Record<string, unknown>;
const fits = (r: Raw, q: Raw) => Object.entries(q).every(([k, c]) => {
  const v = r[k] ?? null;
  if (c === null || typeof c !== 'object') return v === c;
  return Object.entries(c).every(([op, x]) => { if (op === '$in') return (x as unknown[]).includes(v); if (op === '$lt') return (v as number) < (x as number); throw new Error(`Nieobsługiwany operator ${op}`); });
});
export interface FakeOptions { latency?: number; /** Rzuca błąd przed wykonaniem wywołania. */ fail?: (entity: string, method: string) => boolean }

export function fakeEntities(options: FakeOptions = {}) {
  const tables: Record<string, Raw[]> = {};
  let calls = 0;
  const entities = Object.fromEntries(entitySchemas().map(({ name, properties }) => {
    const rows: Raw[] = (tables[name] = []);
    const run = async <T>(method: string, work: () => T): Promise<T> => {
      calls++;
      if (options.latency !== undefined) await new Promise((r) => setTimeout(r, options.latency! * Math.random()));
      if (options.fail?.(name, method)) throw new Error(`Awaria ${name}.${method}`);
      return structuredClone(work());
    };
    const known = (o: Raw) => { for (const [k, v] of Object.entries(o)) { const type = (properties[k] as { type?: string } | undefined)?.type; if (!type || (v !== null && typeof v !== type)) throw new Error(`Złe pole ${name}.${k}`); } };
    return [name, {
      filter: (q: Raw, { limit, cursor }: { limit: number; cursor?: string | null }) => run('filter', () => { known(Object.fromEntries(Object.entries(q).filter(([, v]) => v === null || typeof v !== 'object'))); const all = rows.filter((r) => fits(r, q)), from = Number(cursor ?? 0); return { items: all.slice(from, from + limit), next_cursor: from + limit < all.length ? String(from + limit) : null }; }),
      bulkCreate: (list: Raw[]) => run('bulkCreate', () => { list.forEach(known); rows.push(...structuredClone(list)); }),
      updateMany: (q: Raw, { $set }: { $set: Raw }) => run('updateMany', () => { known($set); const hit = rows.filter((r) => fits(r, q)); hit.forEach((r) => Object.assign(r, structuredClone($set))); return { updated: hit.length }; }),
      deleteMany: (q: Raw) => run('deleteMany', () => { rows.splice(0, rows.length, ...rows.filter((r) => !fits(r, q))); }),
    }];
  })) as Entities;
  return { entities, tables, calls: () => calls };
}

export async function fakeBase44(snapshot: Snapshot, options: FakeOptions = {}) {
  const fake = fakeEntities();
  const load = new Base44Store(fake.entities);
  await load.transaction(async (tx) => { for (const t of Object.keys(ENTITY) as TableName[]) for (const row of snapshot[t]) await tx.insert(t, row as never); });
  const live = fakeEntities(options);
  for (const [name, rows] of Object.entries(fake.tables)) live.tables[name]!.push(...rows);
  return { ...live, store: new Base44Store(live.entities) };
}
