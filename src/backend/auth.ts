import type { User } from '../domain/entities';
import { changePasswordInput, loginInput } from '../domain/shop';
import { ServiceError } from './errors';
import { parse } from './guards';
import { hashPassword, newToken, normalizeCustomerNumber, sha256, UNKNOWN_ACCOUNT_HASH, verifyPassword } from './passwords';
import type { Store } from './store';

const MAX_FAILURES = 5, LOCK_MS = 15 * 60_000;
const OWNER_ID = 'usr_owner';
const SESSION_MS = { client: 30 * 86_400_000, technician: 12 * 3_600_000 };

/** Klient loguje się numerem klienta, a serwisant własnym loginem. */
async function findAccount(store: Store, login: string): Promise<User | undefined> {
  const number = normalizeCustomerNumber(login);
  if (number) {
    const [customer] = await store.find('customers', { number });
    return customer && (await store.find('users', { customerId: customer.id, role: 'client' }))[0];
  }
  const [c] = await store.find('credentials', { login: login.toLowerCase() });
  return c && (await store.get('users', c.id));
}

/** Unieważnia wszystkie sesje, na przykład po zmianie hasła. */
export async function revokeSessions(db: Store, userId: string, at: string) {
  for (const s of await db.find('sessions', { userId })) if (s.expiresAt > at) await db.update('sessions', s.id, { expiresAt: at });
}

export function createAuth({ store, now = () => new Date(), iterations }: { store: Store; now?: () => Date; iterations?: number }) {
  /** Próbę liczymy przed sprawdzeniem hasła, więc równoległe zgadywanie też trafia w limit. */
  async function countAttempt(key: string) {
    const id = await sha256(key);
    await store.transaction(async (tx) => {
      const row = await tx.get('loginAttempts', id);
      const lastAt = now().toISOString();
      if (!row) return tx.insert('loginAttempts', { id, failures: 1, lastAt });
      const expired = now().getTime() - Date.parse(row.lastAt) > LOCK_MS;
      if (!expired && row.failures >= MAX_FAILURES) throw new ServiceError('RATE_LIMITED', 'Za dużo nieudanych prób. Spróbuj ponownie za 15 minut albo poproś serwis o nowe hasło.');
      await tx.update('loginAttempts', id, { failures: expired ? 1 : row.failures + 1, lastAt });
    }, 'login');
    return () => store.update('loginAttempts', id, { failures: 0 });
  }

  async function openSession(user: User) {
    const token = newToken();
    const expiresAt = new Date(now().getTime() + SESSION_MS[user.role]).toISOString();
    await store.insert('sessions', { id: await sha256(token), userId: user.id, expiresAt });
    return { token, user, expiresAt };
  }

  return {
    async login(raw: unknown): Promise<{ token: string; user: User; expiresAt: string }> {
      const input = parse(loginInput, raw);
      const clear = await countAttempt(normalizeCustomerNumber(input.login) ?? input.login.toLowerCase());
      const user = await findAccount(store, input.login);
      const credential = user && (await store.get('credentials', user.id));
      const ok = await verifyPassword(input.password, credential?.passwordHash ?? UNKNOWN_ACCOUNT_HASH);
      if (!user || !credential || !ok) throw new ServiceError('UNAUTHENTICATED', 'Numer lub hasło się nie zgadza.');
      await clear();
      return openSession(user);
    },

    /**
     * Wejście właściciela, którego tożsamość potwierdziła już platforma (Base44). Dzięki temu pierwsze konto
     * serwisanta powstaje bez hasła startowego. Serwer woła tę metodę dopiero po sprawdzeniu roli administratora.
     */
    async ownerLogin(name: string) {
      const user = await store.transaction(async (tx) => {
        const known = await tx.get('users', OWNER_ID);
        if (known) return known;
        const owner: User = { id: OWNER_ID, name: name.trim().slice(0, 120) || 'Właściciel', role: 'technician', customerId: null };
        await tx.insert('users', owner);
        return owner;
      });
      return openSession(user);
    },

    async authenticate(token: string | null | undefined): Promise<User | null> {
      if (!token) return null;
      const s = await store.get('sessions', await sha256(token));
      return s && s.expiresAt > now().toISOString() ? ((await store.get('users', s.userId)) ?? null) : null;
    },

    async logout(token: string | null | undefined): Promise<void> {
      const id = token && (await sha256(token));
      if (id && (await store.get('sessions', id))) await store.update('sessions', id, { expiresAt: now().toISOString() });
    },

    /** Po zmianie hasła wszystkie urządzenia muszą zalogować się ponownie. */
    async changePassword(user: User, raw: unknown): Promise<void> {
      const input = parse(changePasswordInput, raw);
      const clear = await countAttempt(`password:${user.id}`);
      const credential = await store.get('credentials', user.id);
      if (!credential || !(await verifyPassword(input.current, credential.passwordHash))) throw new ServiceError('INVALID', 'Popraw zaznaczone pola.', { current: 'Obecne hasło się nie zgadza.' });
      await clear();
      const passwordHash = await hashPassword(input.next, iterations);
      await store.transaction(async (tx) => {
        const at = now().toISOString();
        await tx.update('credentials', user.id, { passwordHash, changedAt: at });
        await revokeSessions(tx, user.id, at);
      });
    },
  };
}
export type Auth = ReturnType<typeof createAuth>;
