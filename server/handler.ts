import { HTTP_STATUS, ServiceError } from '../src/backend/errors';
import type { BikeService } from '../src/backend/bikeService';
import type { User } from '../src/domain/entities';
import { ROUTES, type Route } from '../src/data/routes';

export interface PhotoFiles { read(photoId: string, size: 'image' | 'thumbnail'): Promise<{ body: Uint8Array<ArrayBuffer>; type: string } | null> }
export interface HandlerDeps {
  service: BikeService;
  /** Zwraca użytkownika na podstawie zweryfikowanej sesji. Rola pochodzi z bazy, nigdy z żądania. */
  authenticate(request: Request): Promise<User | null>;
  photos: PhotoFiles;
  onError?(error: unknown): void;
}
const MAX_BODY = 18 * 1024 * 1024;
const HEADERS = { 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'referrer-policy': 'same-origin' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, 'content-type': 'application/json; charset=utf-8' } });
const failure = (e: ServiceError) => json({ error: { code: e.code, message: e.message, fields: e.fields } }, HTTP_STATUS[e.code]);

const matchers = Object.values(ROUTES).map((route: Route) => ({ route, pattern: new RegExp(`^${route.path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`) }));

async function readJson(request: Request): Promise<unknown> {
  // Typ JSON wymusza zapytanie wstępne CORS, więc obca strona nie wyśle zapisu z ciasteczkiem użytkownika.
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new ServiceError('INVALID', 'Żądanie musi mieć typ application/json.');
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') throw new ServiceError('FORBIDDEN', 'Żądanie z innej strony zostało odrzucone.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) for await (const c of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += c.length;
    if (size > MAX_BODY) throw new ServiceError('INVALID', 'Dane są za duże.');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new ServiceError('INVALID', 'Nieprawidłowy JSON.'); }
}

/** Serwer HTTP oparty na standardowych Request i Response. Działa w Node, w funkcjach Vercel i w Supabase Edge. */
export function createHandler({ service, authenticate, photos, onError = console.error }: HandlerDeps) {
  return async (request: Request): Promise<Response> => {
    try {
      const path = new URL(request.url).pathname.replace(/^\/api(?=\/)/, '');
      const user = await authenticate(request);
      if (!user) throw new ServiceError('UNAUTHENTICATED', 'Zaloguj się, aby zobaczyć dane.');

      const file = /^\/photos\/([\w-]+)\/(image|thumbnail)$/.exec(path);
      if (file && request.method === 'GET') {
        await service.assertPhotoAccess(user, file[1]!);
        const f = await photos.read(file[1]!, file[2] as 'image' | 'thumbnail');
        if (!f) throw new ServiceError('NOT_FOUND', 'Nie znaleziono zdjęcia.');
        return new Response(f.body, { headers: { ...HEADERS, 'content-type': f.type, 'cache-control': 'private, max-age=3600', 'content-security-policy': "default-src 'none'" } });
      }

      for (const { route, pattern } of matchers) {
        const m = pattern.exec(path);
        if (!m || route.method !== request.method) continue;
        let params: Record<string, string>;
        try { params = Object.fromEntries(Object.entries(m.groups ?? {}).map(([k, v]) => [k, decodeURIComponent(v)])); } catch { throw new ServiceError('NOT_FOUND', 'Nieprawidłowy adres.'); }
        return json(await route.run(service, user, params, route.method === 'POST' ? await readJson(request) : undefined));
      }
      throw new ServiceError('NOT_FOUND', 'Nie ma takiego adresu.');
    } catch (e) {
      if (e instanceof ServiceError) return failure(e);
      // Szczegóły błędu zostają w dzienniku serwera.
      onError(e);
      return failure(new ServiceError('UNAVAILABLE', 'Serwer nie mógł wykonać tej operacji. Spróbuj ponownie.'));
    }
  };
}
