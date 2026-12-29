/** Serwer API. Bez DATABASE_URL uruchamia Postgresa w procesie i wczytuje dane demonstracyjne. */
import { createServer } from 'node:http';
import { mkdir } from 'node:fs/promises';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { createAuth } from '../src/backend/auth';
import { createBikeService } from '../src/backend/bikeService';
import { buildDemoSnapshot } from '../src/data/demo';
import { DEMO_PHOTOS } from '../src/app/demoPhotos';
import { migrationSql, pgliteClient, postgresClient } from './clients';
import { modelManifestUrl } from '../src/domain/registry';
import { DEFAULT_SETTINGS } from '../src/domain/shop';
import { shopHour } from '../src/domain/workshop';
import { activeChannels, runDeliveries } from './deliveries';
import { createHandler } from './handler';
import { diskPhotos } from './photoFiles';
import { sendersFromEnv } from './senders';
import { importSnapshot, PostgresStore, type SqlClient } from './postgresStore';

const production = process.env.NODE_ENV === 'production';
if (production && !process.env.DATABASE_URL) throw new Error('W produkcji ustaw DATABASE_URL. Baza w procesie zawiera dane i hasła demonstracyjne.');

const dataDir = process.env.DATA_DIR ?? '.data';
async function connect(): Promise<SqlClient> {
  if (process.env.DATABASE_URL) {
    const { default: postgres } = await import('postgres');
    // Pooler Supabase w trybie transakcji nie obsługuje przygotowanych zapytań.
    return postgresClient(postgres(process.env.DATABASE_URL, { prepare: false, max: 10 }));
  }
  const { PGlite } = await import('@electric-sql/pglite');
  if (dataDir !== ':memory:') await mkdir(dataDir, { recursive: true });
  const db = await PGlite.create(dataDir === ':memory:' ? undefined : `${dataDir}/pg-5`);
  const ready = await db.query("select 1 from information_schema.schemata where schema_name = 'bike_service'");
  const client = pgliteClient(db);
  if (!ready.rows.length) { await db.exec(await migrationSql()); await importSnapshot(new PostgresStore(client), await buildDemoSnapshot(DEMO_PHOTOS)); }
  return client;
}

const store = new PostgresStore(await connect());
const photos = diskPhotos(`${dataDir === ':memory:' ? '.data' : dataDir}/photos`);
const senders = sendersFromEnv(process.env, DEFAULT_SETTINGS.info.name);
const service = createBikeService({ store, photos, channels: activeChannels(senders), resolveManifestUrl: modelManifestUrl('/') });
const handle = createHandler({ service, auth: createAuth({ store }), secureCookies: production, photos });
// Jeden przebieg naraz: kolejka SMS i e-mail co 30 sekund, przypomnienia o przeglądach co godzinę.
let remindedAt = 0;
(async function tick(): Promise<void> {
  try {
    // Przypomnienia wychodzą tylko w dzień, żeby SMS nie obudził klienta w nocy.
    const hour = Number(shopHour(new Date()).slice(0, 2));
    if (hour >= 9 && hour < 19 && Date.now() - remindedAt > 3_600_000) { await service.remindAllInspections(); await service.remindVisits(); remindedAt = Date.now(); }
    await runDeliveries({ store, senders });
  } catch (e) { console.error(e); }
  setTimeout(() => void tick(), 30_000).unref();
})();
const port = Number(process.env.PORT ?? 8787);

createServer((req, res) => void (async () => {
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : (Readable.toWeb(req) as ReadableStream);
  const request = new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, body, duplex: 'half' } as RequestInit);
  const response = await handle(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
})().catch((e) => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); })).listen(port, '127.0.0.1', () => console.log(`API: http://localhost:${port}/api`));
