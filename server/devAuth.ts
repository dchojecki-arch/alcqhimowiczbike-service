import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Store } from '../src/backend/store';
import type { User } from '../src/domain/entities';

/**
 * Logowanie tylko do pracy lokalnej: wybór konta bez hasła. Serwer włącza je wyłącznie poza produkcją.
 * W produkcji zastępuje je Supabase Auth przez ten sam interfejs `authenticate`.
 */
export function createDevAuth(store: Store, secret = randomBytes(32)) {
  const sign = (id: string) => createHmac('sha256', secret).update(id).digest('base64url');
  return {
    async authenticate(request: Request): Promise<User | null> {
      const raw = /(?:^|;\s*)dev_session=([^;]+)/.exec(request.headers.get('cookie') ?? '')?.[1];
      if (!raw) return null;
      const at = raw.lastIndexOf('.');
      const id = raw.slice(0, at);
      const given = Buffer.from(raw.slice(at + 1)), expected = Buffer.from(sign(id));
      if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
      return (await store.get('users', id)) ?? null;
    },
    async login(request: Request): Promise<Response> {
      if (request.method !== 'POST' || !request.headers.get('content-type')?.startsWith('application/json')) return new Response(null, { status: 405 });
      const { userId } = (await request.json().catch(() => ({}))) as { userId?: unknown };
      const user = typeof userId === 'string' ? await store.get('users', userId) : undefined;
      if (!user) return new Response(null, { status: 404 });
      return new Response(null, { status: 204, headers: { 'set-cookie': `dev_session=${user.id}.${sign(user.id)}; HttpOnly; SameSite=Strict; Path=/` } });
    },
  };
}
