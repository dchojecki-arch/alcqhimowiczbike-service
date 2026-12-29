import { ServiceError } from '../backend/errors';
import { createHttpAccount, createHttpRepository } from '../data/repositories';
import type { AccountClient, BikeRepository } from '../data/repository';

/** Skąd aplikacja bierze dane. Ekrany nie wiedzą, czy to serwer, czy wersja demonstracyjna. */
export interface AppBackend {
  account: AccountClient;
  /** Repozytorium zalogowanej osoby albo null, gdy trzeba się zalogować. */
  connect(): Promise<BikeRepository | null>;
  /** Istnieje tylko w wersji bez serwera. */
  data?: LocalData;
}
/** Gdzie zapisują się własne dane: na koncie Claude właściciela, w tej przeglądarce albo nigdzie. */
export type Saved = 'account' | 'browser' | 'none';
export interface LocalData {
  /** True: własne dane. False: dane demonstracyjne. */
  readonly own: boolean;
  readonly saved: Saved;
  /** Jawne konta istnieją tylko w danych demonstracyjnych. */
  readonly logins: Record<'client' | 'technician', { login: string; password: string }> | null;
  /** Wejście bez hasła. Przy własnych danych klientem jest właściciel podanego roweru. */
  enter(role: 'client' | 'technician', bicycleId?: string): Promise<void>;
  use(own: boolean): Promise<void>;
  clear(): Promise<void>;
  /** Pobiera zmiany zapisane na innym urządzeniu. */
  sync(): Promise<boolean>;
}

export function httpBackend(baseUrl: string): AppBackend {
  const repository = createHttpRepository(baseUrl);
  return {
    account: createHttpAccount(baseUrl),
    async connect() {
      try { await repository.getSession(); return repository; }
      catch (e) { if (e instanceof ServiceError && e.code === 'UNAUTHENTICATED') return null; throw e; }
    },
  };
}
