/** Serwer do pracy lokalnej. Bez DATABASE_URL uruchamia Postgresa w procesie i wczytuje dane demonstracyjne. */
import { createServer } from 'node:http';
import { mkdir } from 'node:fs/promises';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { createBikeService } from '../src/backend/bikeService';
import { buildDemoSnapshot, demoManifestUrl } from '../src/data/demo';
import { DEMO_PHOTOS } from '../src/app/demoPhotos';
import { migrationSql, pgliteClient, postgresClient } from './clients';
import { createDevAuth } from './devAuth';
import { createHandler } from './handler';
import { diskPhotos } from './photoFiles';
import { importSnapshot, PostgresStore, type SqlClient } from './postgresStore';

if (process.env.NODE_ENV === 'production') throw new Error('Ten serwer ma logowanie bez hasła i służy tylko do pracy lokalnej. W produkcji podłącz Supabase Auth do createHandler.');

const dataDir = process.env.DATA_DIR ?? '.data';
async function connect(): Promise<SqlClient> {
  if (process.env.DATABASE_URL) {
    const { default: postgres } = await import('postgres');
    // Pooler Supabase w trybie transakcji nie obsługuje przygotowanych zapytań.
    return postgresClient(postgres(process.env.DATABASE_URL, { prepare: false, max: 10 }));
  }
  const { PGlite } = await import('@electric-sql/pglite');
  await mkdir(dataDir, { recursive: true });
  const db = await PGlite.create(process.env.DATA_DIR === ':memory:' ? undefined : `${dataDir}/pg`);
  const ready = await db.query("select 1 from information_schema.schemata where schema_name = 'bike_service'");
  const client = pgliteClient(db);
  if (!ready.rows.length) { await db.exec(await migrationSql()); await importSnapshot(new PostgresStore(client), await buildDemoSnapshot(DEMO_PHOTOS)); }
  return client;
}

const store = new PostgresStore(await connect());
const photos = diskPhotos(`${dataDir === ':memory:' ? '.data' : dataDir}/photos`);
const service = createBikeService({ store, photos, resolveManifestUrl: demoManifestUrl('/') });
const auth = createDevAuth(store);
const handle = createHandler({ service, authenticate: auth.authenticate, photos });
const port = Number(process.env.PORT ?? 8787);

createServer((req, res) => void (async () => {
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : (Readable.toWeb(req) as ReadableStream);
  const request = new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, body, duplex: 'half' } as RequestInit);
  const response = req.url === '/api/dev/login' ? await auth.login(request) : await handle(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
})().catch((e) => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); })).listen(port, '127.0.0.1', () => console.log(`API: http://localhost:${port}/api`));
