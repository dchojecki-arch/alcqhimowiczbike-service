import { httpBackend, type AppBackend } from '../src/app/backend';
import { OWNER_RETURN } from '../src/app/Landing';
import { ServiceError } from '../src/backend/errors';
import { request } from '../src/data/repositories';

/** Logowanie Base44 służy tylko właścicielowi. Klienci i serwisanci mają numery, loginy i hasła z serwisu. */
export interface PlatformLogin { token(): string | null; redirect(returnTo: string): void }

export function base44Backend(baseUrl: string, platform: PlatformLogin, fetchImpl: typeof fetch = (...a) => fetch(...a)): AppBackend {
  const backend = httpBackend(baseUrl);
  /** Strona właśnie znika, więc obietnica nigdy się nie kończy, a przycisk pozostaje zajęty. */
  const leave = () => { platform.redirect(`/?${OWNER_RETURN}=1`); return new Promise<never>(() => {}); };
  return {
    ...backend,
    account: {
      ...backend.account,
      async ownerLogin() {
        const token = platform.token();
        if (!token) return leave();
        try { await request((url, init) => fetchImpl(url, { ...init, headers: { ...init?.headers as Record<string, string>, authorization: `Bearer ${token}` } }), `${baseUrl}/auth/owner`, 'POST'); }
        catch (e) { if (e instanceof ServiceError && e.code === 'UNAUTHENTICATED') return leave(); throw e; }
      },
    },
  };
}
