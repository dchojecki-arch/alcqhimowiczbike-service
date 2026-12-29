import { ServiceError } from '../backend/errors';
import { createHttpAccount, createHttpRepository, createLocalRepository } from '../data/repositories';
import type { AccountClient, BikeRepository } from '../data/repository';

/** Skąd aplikacja bierze dane. Ekrany nie wiedzą, czy to serwer, czy wersja demonstracyjna. */
export interface AppBackend {
  account: AccountClient;
  /** Repozytorium zalogowanej osoby albo null, gdy trzeba się zalogować. */
  connect(): Promise<BikeRepository | null>;
  /** Jawne konta istnieją tylko w wersji demonstracyjnej. */
  demo?: Record<'client' | 'technician', { login: string; password: string }>;
}

export function httpBackend(baseUrl: string, fetchImpl?: typeof fetch): AppBackend {
  const repository = createHttpRepository(baseUrl, fetchImpl);
  return {
    account: createHttpAccount(baseUrl, fetchImpl),
    async connect() {
      try { await repository.getSession(); return repository; }
      catch (e) { if (e instanceof ServiceError && e.code === 'UNAUTHENTICATED') return null; throw e; }
    },
  };
}

/** Prawdziwe reguły i logowanie działają w pamięci przeglądarki. Odświeżenie strony przywraca dane. */
export async function demoBackend(role: string | null): Promise<AppBackend> {
  const [{ createDemoApp, DEMO_LOGINS }, { DEMO_PHOTOS }] = await Promise.all([import('../data/demo'), import('./demoPhotos')]);
  const { service, auth } = await createDemoApp('./', DEMO_PHOTOS);
  let token: string | null = null;
  const start = role === 'serwisant' ? DEMO_LOGINS.technician : role === 'klient' ? DEMO_LOGINS.client : null;
  if (start) token = (await auth.login(start)).token;
  return {
    demo: DEMO_LOGINS,
    account: {
      getShopInfo: () => service.getPublicInfo(),
      async login(login, password) { token = (await auth.login({ login, password })).token; },
      async logout() { await auth.logout(token); token = null; },
      async changePassword(input) { const user = await auth.authenticate(token); if (!user) throw new ServiceError('UNAUTHENTICATED', 'Zaloguj się ponownie.'); await auth.changePassword(user, input); token = null; },
    },
    async connect() { const user = await auth.authenticate(token); return user && createLocalRepository(service, user); },
  };
}
