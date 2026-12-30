import { httpBackend, type AppBackend } from '../src/app/backend';
import { request } from '../src/data/repositories';
import type { Call, CallResult } from './server';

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

/**
 * Wszyscy logują się loginem albo numerem i hasłem z serwisu. Wejście bez hasła widzi tylko właściciel w edytorze Base44,
 * bo tam platforma już go zalogowała. To droga awaryjna, gdy zapomni hasła. Uprawnienia i tak sprawdza serwer.
 */
export function base44Backend(baseUrl: string, call: ServerCall, ownerSignedIn: boolean): AppBackend {
  const fetchImpl = serverFetch(baseUrl, call), backend = httpBackend(baseUrl, fetchImpl);
  if (!ownerSignedIn) return backend;
  return { ...backend, account: { ...backend.account, async ownerLogin() { await request(fetchImpl, `${baseUrl}/auth/owner`, 'POST'); } } };
}
