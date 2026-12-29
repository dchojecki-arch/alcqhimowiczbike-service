import { readFile, readdir } from 'node:fs/promises';
import type { PGlite, Transaction } from '@electric-sql/pglite';
import type { Sql, TransactionSql } from 'postgres';
import type { SqlClient } from './postgresStore';

const MIGRATIONS = new URL('../supabase/migrations/', import.meta.url);
export async function migrationSql(): Promise<string> {
  const files = (await readdir(MIGRATIONS)).filter((f) => f.endsWith('.sql')).sort();
  return (await Promise.all(files.map((f) => readFile(new URL(f, MIGRATIONS), 'utf8')))).join('\n');
}

/** Postgres wewnątrz procesu: praca lokalna i testy bez instalowania bazy. */
export function pgliteClient(db: PGlite): SqlClient {
  const wrap = (c: PGlite | Transaction): Omit<SqlClient, 'begin'> => ({ query: async (sql, params) => (await c.query<Record<string, unknown>>(sql, params)).rows });
  return {
    ...wrap(db),
    begin: (work) => db.transaction(async (tx) => { await tx.query('set transaction isolation level serializable'); return work({ ...wrap(tx), begin: () => { throw new Error('Zagnieżdżona transakcja'); } }); }) as ReturnType<typeof work>,
  };
}

/** Prawdziwy serwer Postgres, na przykład Supabase przez pooler. */
export function postgresClient(sql: Sql): SqlClient {
  const wrap = (c: Sql | TransactionSql): Omit<SqlClient, 'begin'> => ({ query: async (q, params) => [...(await c.unsafe(q, params as never[]))] as Record<string, unknown>[] });
  return { ...wrap(sql), begin: (work) => sql.begin('isolation level serializable', (tx) => work({ ...wrap(tx), begin: () => { throw new Error('Zagnieżdżona transakcja'); } })) as ReturnType<typeof work> };
}
