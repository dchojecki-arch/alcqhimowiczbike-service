import { HTTP_STATUS, ServiceError } from '../src/backend/errors';
import type { BikeService } from '../src/backend/bikeService';
import type { Auth } from '../src/backend/auth';
import { ROUTES, type Route } from '../src/data/routes';

export interface PhotoFiles { read(photoId: string, size: 'image' | 'thumbnail'): Promise<{ body: Uint8Array<ArrayBuffer>; type: string } | null>; readModel(fileId: string): Promise<Uint8Array<ArrayBuffer> | null> }
export interface HandlerDeps {
  service: BikeService;
  auth: Auth;
  /** W produkcji ciasteczko sesji działa wyłącznie przez HTTPS. */
  secureCookies: boolean;
  photos: PhotoFiles;
  /**
   * `Strict` jest domyślne. Gdy platforma pokazuje aplikację w ramce z innej domeny, ciasteczko musi być `None; Partitioned`,
   * a przed zapisem z obcej strony chronią wtedy typ JSON i nagłówek Sec-Fetch-Site sprawdzane w `readJson`.
   */
  sameSite?: 'Strict' | 'None; Partitioned';
  /** Rozpoznaje właściciela po koncie platformy. Zwraca null dla niezalogowanych i rzuca FORBIDDEN dla pozostałych. */
  owner?(request: Request): Promise<{ name: string } | null>;
  onError?(error: unknown): void;
  /** Adres, pod którym działa serwer. */
  base?: string;
}
const MAX_BODY = 18 * 1024 * 1024;
const HEADERS = { 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'referrer-policy': 'same-origin' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, 'content-type': 'application/json; charset=utf-8' } });
const failure = (e: ServiceError) => json({ error: { code: e.code, message: e.message, fields: e.fields } }, HTTP_STATUS[e.code]);

const COOKIE = 'bike_session';
const sessionToken = (r: Request) => new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})(?:;|$)`).exec(r.headers.get('cookie') ?? '')?.[1] ?? null;

const matchers = Object.values(ROUTES).map((route: Route) => ({ route, pattern: new RegExp(`^${route.path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`) }));

const pathUnder = (base: string, url: string) => { const { pathname } = new URL(url); return pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : pathname; };

async function readJson(request: Request): Promise<unknown> {
  // Typ JSON wymusza zapytanie wstępne CORS, więc obca strona nie wyśle zapisu z ciasteczkiem użytkownika.
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new ServiceError('INVALID', 'Żądanie musi mieć typ application/json.');
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') throw new ServiceError('FORBIDDEN', 'Żądanie z innej strony zostało odrzucone.');
  const decoder = new TextDecoder();
  let text = '', size = 0;
  if (request.body) for await (const c of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += c.length;
    if (size > MAX_BODY) throw new ServiceError('INVALID', 'Dane są za duże.');
    text += decoder.decode(c, { stream: true });
  }
  try { return JSON.parse(text + decoder.decode()); } catch { throw new ServiceError('INVALID', 'Nieprawidłowy JSON.'); }
}

/** Serwer HTTP oparty na standardowych Request i Response. Działa w Node, w funkcjach Vercel i w Supabase Edge. */
export function createHandler({ service, auth, secureCookies, photos, sameSite = 'Strict', owner, onError = console.error, base = '/api' }: HandlerDeps) {
  const sessionCookie = (value: string, maxAge: number) => `${COOKIE}=${value}; HttpOnly; SameSite=${sameSite}; Path=/; Max-Age=${maxAge}${secureCookies ? '; Secure' : ''}`;
  const signedIn = (s: { token: string; expiresAt: string }) => { const r = json({ ok: true }); r.headers.set('set-cookie', sessionCookie(s.token, Math.floor((Date.parse(s.expiresAt) - Date.now()) / 1000))); return r; };
  const signedOut = () => { const r = json({ ok: true }); r.headers.set('set-cookie', sessionCookie('', 0)); return r; };
  return async (request: Request): Promise<Response> => {
    try {
      const path = pathUnder(base, request.url);
      const token = sessionToken(request);
      if (path === '/shop' && request.method === 'GET') return json(await service.getPublicInfo());
      if (path === '/auth/login' && request.method === 'POST') return signedIn(await auth.login(await readJson(request)));
      if (owner && path === '/auth/owner' && request.method === 'POST') {
        await readJson(request);
        const who = await owner(request);
        if (!who) throw new ServiceError('UNAUTHENTICATED', 'Zaloguj się na konto właściciela aplikacji.');
        return signedIn(await auth.ownerLogin(who.name));
      }
      if (path === '/auth/logout' && request.method === 'POST') { await readJson(request); await auth.logout(token); return signedOut(); }
      const user = await auth.authenticate(token);
      if (!user) throw new ServiceError('UNAUTHENTICATED', 'Zaloguj się, aby zobaczyć dane.');

      if (path === '/auth/password' && request.method === 'POST') { await auth.changePassword(user, await readJson(request)); return signedOut(); }

      const file = /^\/photos\/([\w-]+)\/(image|thumbnail)$/.exec(path);
      if (file && request.method === 'GET') {
        await service.assertPhotoAccess(user, file[1]!);
        const f = await photos.read(file[1]!, file[2] as 'image' | 'thumbnail');
        if (!f) throw new ServiceError('NOT_FOUND', 'Nie znaleziono zdjęcia.');
        return new Response(f.body, { headers: { ...HEADERS, 'content-type': f.type, 'cache-control': 'private, max-age=3600', 'content-security-policy': "default-src 'none'" } });
      }

      const model = /^\/models\/([\w-]+)\/([\w-]+)$/.exec(path);
      if (model && request.method === 'GET') {
        await service.assertModelAccess(user, model[1]!, model[2]!);
        const body = await photos.readModel(model[2]!);
        if (!body) throw new ServiceError('NOT_FOUND', 'Nie znaleziono modelu.');
        return new Response(body, { headers: { ...HEADERS, 'content-type': 'model/gltf-binary', 'content-length': String(body.length), 'cache-control': 'private, max-age=3600', 'content-security-policy': "default-src 'none'" } });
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
