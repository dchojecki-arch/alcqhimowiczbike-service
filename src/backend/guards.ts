import type { z } from 'zod';
import type { Bicycle, Permission, User } from '../domain/entities';
import { DEFAULT_SETTINGS, type Channels, type Notification, type ShopSettings } from '../domain/shop';
import { shopDay } from '../domain/workshop';
import { ServiceError } from './errors';
import { canAccessBicycle, hasPermission } from './permissions';
import type { Store } from './store';

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) fields[i.path.join('.')] ??= i.message;
  throw new ServiceError('INVALID', 'Popraw zaznaczone pola.', fields);
}

export const plDate = (d: string) => d.split('-').reverse().join('.');
export const bikeLabel = (b: Bicycle) => `${b.brand} ${b.model}`;
export const invalid = (field: string, message: string) => new ServiceError('INVALID', 'Popraw zaznaczone pola.', { [field]: message });
/** Ustawienia zapisane przed dodaniem nowej sekcji dostają jej wartości początkowe. */
export const readSettings = async (db: Store): Promise<ShopSettings> => ({ ...DEFAULT_SETTINGS, ...(await db.get('settings', 'shop'))?.data });

/** Wspólne dla wszystkich reguł: uprawnienia, dostęp do roweru, dziennik zmian i powiadomienia. */
export function createGuards(store: Store, now: () => Date, newId: () => string, channels: Channels = { SMS: false, EMAIL: false }) {
  const requirePermission = (user: User, p: Permission) => {
    if (!hasPermission(user, p)) throw new ServiceError('FORBIDDEN', 'Nie masz uprawnień do tej operacji.');
  };
  return {
    requirePermission,
    /** Dzień w czasie serwisu, a nie UTC: tuż po północy byłby jeszcze wczorajszy. */
    today: () => shopDay(now()),
    /** Cudzy rower daje ten sam błąd co nieistniejący, żeby nie ujawniać, że istnieje. */
    async bicycleFor(user: User, bicycleId: string, db: Store = store): Promise<Bicycle> {
      requirePermission(user, 'bike:read');
      const b = await db.get('bicycles', bicycleId);
      if (!b || !canAccessBicycle(user, b)) throw new ServiceError('NOT_FOUND', 'Nie znaleziono roweru.');
      return b;
    },
    audit: (db: Store, user: User, action: string, entity: string, entityId: string, detail: string) =>
      db.insert('audit', { id: newId(), at: now().toISOString(), actorId: user.id, action, entity, entityId, detail }),
    channels,
    /**
     * `customerId: null` kieruje powiadomienie do serwisu. `outside` dodaje je do kolejki SMS i e-mail,
     * ale tylko w kanałach, które mają dostawcę i kontakt klienta. Wysyła je `server/deliveries.ts` po zapisie transakcji.
     */
    async notify(db: Store, n: Pick<Notification, 'customerId' | 'bicycleId' | 'view' | 'title' | 'body'>, { id = newId(), outside = false } = {}) {
      const at = now().toISOString();
      await db.insert('notifications', { id, ...n, createdAt: at, readAt: null });
      const customer = outside && n.customerId ? await db.get('customers', n.customerId) : null;
      for (const [channel, recipient] of [['SMS', customer?.phone], ['EMAIL', customer?.email]] as const)
        if (recipient && channels[channel]) await db.insert('deliveries', { id: newId(), notificationId: id, customerId: customer!.id, channel, recipient, status: 'PENDING', attempts: 0, error: null, createdAt: at, updatedAt: at });
    },
  };
}
export type Guards = ReturnType<typeof createGuards>;
