import { httpBackend, type AppBackend } from '../src/app/backend';
import { OWNER_RETURN } from '../src/app/Landing';
import { ServiceError } from '../src/backend/errors';
import { request } from '../src/data/repositories';
import type { Call, CallResult } from './server';

/** Logowanie Base44 służy tylko właścicielowi. Klienci i serwisanci mają numery, loginy i hasła z serwisu. */
export interface PlatformLogin { token(): string | null; redirect(returnTo: string): void }
/** Funkcja serwerowa `serwis` z projektu Base44. Token Base44 dołącza do niej szablon. */
export type ServerCall = (call: Call) => Promise<Omit<CallResult, 'cookie'>>;

const SIGN_IN = ['/auth/login', '/auth/owner'], SIGN_OUT = ['/auth/logout', '/auth/password'];

/**
 * Zamienia zapytania aplikacji na wywołania funkcji serwerowej. Sesja jest w ciasteczku HttpOnly.
 * Podgląd w ramce, zwłaszcza na iPhonie, może blokować ciasteczka. Wtedy sesja żyje w pamięci strony do jej odświeżenia.
 */
export function serverFetch(baseUrl: string, call: ServerCall): typeof fetch {
  let session: string | undefined;
  const send = async (c: Call) => {
    try { return await call({ ...c, ...(session ? { session } : {}) }); }
    catch (e) {
      if (e instanceof TypeError) throw e;
      console.error(e);
      return { status: 503, body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'Base44 nie przyjęło tego zapytania. Spróbuj ponownie za chwilę.' } }) };
    }
  };
  return async (input, init) => {
    const path = String(input).slice(baseUrl.length), c: Call = { method: init?.method === 'POST' ? 'POST' : 'GET', path, ...(init?.body ? { body: String(init.body) } : {}) };
    if (SIGN_IN.includes(path)) session = undefined;
    let r = await send(c);
    if (r.status === 200 && SIGN_IN.includes(path) && (await send({ method: 'GET', path: '/session' })).status === 401) {
      r = await send({ ...c, handOver: true });
      session = (r as CallResult).session;
    }
    if (r.status === 200 && SIGN_OUT.includes(path)) session = undefined;
    return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json' } });
  };
}

export function base44Backend(baseUrl: string, platform: PlatformLogin, call: ServerCall): AppBackend {
  const fetchImpl = serverFetch(baseUrl, call), backend = httpBackend(baseUrl, fetchImpl);
  /** Strona właśnie znika, więc obietnica nigdy się nie kończy, a przycisk pozostaje zajęty. */
  const leave = () => { platform.redirect(`/?${OWNER_RETURN}=1`); return new Promise<never>(() => {}); };
  return {
    ...backend,
    account: {
      ...backend.account,
      async ownerLogin() {
        if (!platform.token()) return leave();
        try { await request(fetchImpl, `${baseUrl}/auth/owner`, 'POST'); }
        catch (e) { if (e instanceof ServiceError && e.code === 'UNAUTHENTICATED') return leave(); throw e; }
      },
    },
  };
}
