/**
 * Lokalna namiastka platformy Base44 do testów: API encji, plików i kont oraz bramka, która dodaje nagłówki platformy.
 * `npx tsx base44/platform.ts <adres aplikacji Base44> <port>`. Dane zaczynają się puste i żyją w pamięci.
 */
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import { fakeEntities } from './fake';

const app = new URL(process.argv[2] ?? 'http://localhost:4175'), port = Number(process.argv[3] ?? 4174), self = `http://localhost:${port}`;
const latency = Number(process.env.LATENCY ?? 0);
const { entities, calls } = fakeEntities({ latency });
/** Konta Base44: właściciel aplikacji i przypadkowa zalogowana osoba. */
const PEOPLE: Record<string, object> = { wlasciciel: { id: 'u1', role: 'admin', full_name: 'Jan Testowy' }, obcy: { id: 'u2', role: 'user', full_name: 'Ktoś Obcy' } };
const files = new Map<string, Uint8Array<ArrayBuffer>>();
let person = 'wlasciciel';

const body = async (r: IncomingMessage) => { const parts: Buffer[] = []; for await (const c of r) parts.push(c as Buffer); return Buffer.concat(parts); };
const send = (res: ServerResponse, value: unknown, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value ?? null)); };

async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (url.pathname.endsWith('/entities/User/me')) return PEOPLE[token ?? ''] ? send(res, PEOPLE[token!]) : send(res, { message: 'Unauthorized' }, 401);
  // Logowanie właściciela: aplikacja z własnymi stronami logowania dostaje z platformy tylko te adresy. Strony /login platforma nie podaje.
  if (url.pathname.includes('/public/login-info/by-id/')) return send(res, { name: 'Alchimowicz BIKE', auth_config: { mfa_policy: 'off', enable_username_password: true, enable_email_code_login: false, enable_google_login: true } });
  if (url.pathname === '/api/apps/auth/login') { const back = new URL(url.searchParams.get('from_url') ?? '/', self); back.searchParams.set('access_token', person); res.writeHead(302, { location: back.href }); return res.end(); }
  if (url.pathname.endsWith('/auth/login')) return (JSON.parse(String(await body(req))) as { password: string }).password === 'dobre-haslo' ? send(res, { access_token: person }) : send(res, { detail: 'Invalid email or password' }, 401);
  const core = /integration-endpoints\/Core\/(\w+)$/.exec(url.pathname)?.[1], entity = /\/entities\/(\w+)(\/.+)?$/.exec(url.pathname);
  // Zwykłe konto ani gość nie ma dostępu do encji, tak jak w regułach RLS.
  if ((core || entity) && token !== 'service' && token !== 'wlasciciel') return send(res, { message: 'Forbidden' }, 403);
  if (core === 'UploadPrivateFile') {
    const form = await new Response(new Uint8Array(await body(req)), { headers: { 'content-type': req.headers['content-type']! } }).formData();
    const id = `file_${files.size}`; files.set(id, new Uint8Array(await (form.get('file') as File).arrayBuffer()));
    return send(res, { file_uri: id });
  }
  if (core === 'CreateFileSignedUrl') return send(res, { signed_url: `${self}/__plik/${(JSON.parse(String(await body(req))) as { file_uri: string }).file_uri}` });
  if (!entity) return send(res, {});
  const table = entities[entity[1]!]!, rest = entity[2];
  if (req.method === 'GET' && rest === '/v2/list') return send(res, await table.filter(JSON.parse(url.searchParams.get('q') ?? '{}'), { limit: Number(url.searchParams.get('limit')), cursor: url.searchParams.get('cursor') }));
  const data = JSON.parse(String(await body(req)));
  if (rest === '/bulk') return send(res, await table.bulkCreate(data));
  if (rest === '/update-many') return send(res, await table.updateMany(data.query, data.data));
  if (req.method === 'DELETE' && !rest) return send(res, await table.deleteMany(data));
  return send(res, { message: `Nieobsługiwane ${req.method} ${url.pathname}` }, 501);
}

createServer((req, res) => void (async () => {
  const url = new URL(req.url!, self);
  if (url.pathname.startsWith('/api/apps/') || url.pathname.startsWith('/api/app-logs')) return api(req, res, url);
  if (url.pathname.startsWith('/__plik/')) { res.writeHead(200, { 'content-type': 'application/octet-stream' }); return res.end(files.get(url.pathname.slice(8))); }
  if (url.pathname === '/__stan') { person = url.searchParams.get('osoba') ?? person; return send(res, { calls: calls() }); }
  // Podgląd Base44 odrzuca zapisy na adresy API aplikacji.
  if (url.pathname.startsWith('/api/') && req.method !== 'GET') { res.writeHead(405); return res.end('Method Not Allowed'); }
  const headers = { ...req.headers, 'base44-app-id': '6b3401a0a11ff5148ef614cd', 'base44-api-url': self, 'base44-service-authorization': 'Bearer service' };
  const up = httpRequest(new URL(req.url!, app), { method: req.method, headers }, (r) => { res.writeHead(r.statusCode!, r.headers); r.pipe(res); });
  up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  req.pipe(up);
})().catch((e) => { console.error(e); if (!res.headersSent) send(res, { message: 'Błąd namiastki' }, 500); })).listen(port, () => console.log(`Namiastka Base44: ${self}`));
