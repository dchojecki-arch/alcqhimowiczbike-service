import type { User } from '../domain/entities';
import type { Estimate } from '../domain/shop';
import type { Guards } from './guards';
import type { Store } from './store';

/** Nowy szkic z kolejnym numerem w roku. Powstaje z formularza kosztorysu albo z kroków wizyty. */
export async function insertDraft(db: Store, user: User, at: { guards: Guards; now: () => Date; newId: () => string }, facts: Pick<Estimate, 'bicycleId' | 'diagnosis' | 'items' | 'validUntil'>): Promise<Estimate> {
  const prefix = `K/${at.guards.today().slice(0, 4)}/`;
  const next = Math.max(0, ...(await db.find('estimates', {})).filter((x) => x.number.startsWith(prefix)).map((x) => Number(x.number.slice(prefix.length)))) + 1;
  const e: Estimate = {
    id: at.newId(), number: `${prefix}${String(next).padStart(4, '0')}`, status: 'DRAFT', revision: 0, serviceOrderId: null, technicianId: user.id, technicianName: user.name,
    createdAt: at.now().toISOString(), sentAt: null, decidedAt: null, decisionNote: null, completedAt: null, ...facts,
  };
  await db.insert('estimates', e);
  await at.guards.audit(db, user, 'estimate.create', 'estimates', e.id, e.number);
  return e;
}
