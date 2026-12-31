import type { User } from '../domain/entities';
import { computeStats, VISIT_GAP_MS, type Stats } from '../domain/stats';
import { currentVersions } from './history';
import type { ShopContext } from './shopService';

/** Liczby dla serwisu i zapis wejść klientów. */
export function createStatsService({ store, now, guards }: Pick<ShopContext, 'store' | 'now' | 'guards'>) {
  return {
    async getStats(user: User): Promise<Stats> {
      guards.requirePermission(user, 'shop:manage');
      const [users, bicycles, audit, appointments, cards, estimates, visits, history] = await Promise.all([
        store.find('users', { role: 'client' }), store.find('bicycles', {}), store.find('audit', { action: 'bicycle.create' }), store.find('appointments', {}), store.find('serviceCards', {}),
        store.find('estimates', {}), store.find('visits', {}), store.find('history', {}),
      ]);
      return computeStats({ today: guards.today(), users, bicycles, audit, appointments, cards, estimates, visits, history: currentVersions(history) });
    },
    /** Liczymy tylko klientów. Identyfikator z numerem półgodziny nie pozwala policzyć jednego wejścia dwa razy. */
    async recordVisit(user: User): Promise<{ ok: true }> {
      if (user.role !== 'client') return { ok: true };
      const at = now(), slot = Math.floor(at.getTime() / VISIT_GAP_MS), key = (n: number) => `${user.id}_${n}`;
      const counted = async (db = store) => {
        const [same, previous] = await Promise.all([db.get('visits', key(slot)), db.get('visits', key(slot - 1))]);
        return Boolean(same) || (previous !== undefined && at.getTime() - Date.parse(previous.at) < VISIT_GAP_MS);
      };
      if (!await counted()) await store.transaction(async (tx) => { if (!await counted(tx)) await tx.insert('visits', { id: key(slot), userId: user.id, at: at.toISOString() }); }, 'login');
      return { ok: true };
    },
  };
}
