import type { Store } from '../src/backend/store';
import type { Channel, Channels, Delivery, Notification } from '../src/domain/shop';

export interface OutsideMessage { recipient: string; title: string; body: string }
/** Dostawca przekazuje jedną wiadomość. `retry: false` oznacza błąd, którego ponowienie nie naprawi. */
export interface Sender { send(message: OutsideMessage): Promise<void> }
export class DeliveryError extends Error { constructor(message: string, readonly retry: boolean) { super(message); } }
export type Senders = Partial<Record<Channel, Sender>>;
export const activeChannels = (s: Senders): Channels => ({ SMS: Boolean(s.SMS), EMAIL: Boolean(s.EMAIL) });

const MAX_ATTEMPTS = 5, STUCK_MS = 10 * 60_000;

/**
 * Opróżnia kolejkę. Wiersz jest najpierw zajmowany w transakcji, więc dwa serwery nie wyślą tej samej wiadomości.
 * Przerwanej wysyłki nie ponawiamy: nie wiadomo, czy dostawca ją przyjął, a klient nie powinien dostać dwóch SMS-ów.
 */
export async function runDeliveries({ store, senders, now = () => new Date() }: { store: Store; senders: Senders; now?: () => Date }): Promise<void> {
  const patch = (id: string, p: Partial<Delivery>) => store.update('deliveries', id, { ...p, updatedAt: now().toISOString() });
  for (const d of await store.find('deliveries', { status: 'SENDING' })) if (now().getTime() - Date.parse(d.updatedAt) > STUCK_MS) await patch(d.id, { status: 'FAILED', error: 'Wysyłka została przerwana' });
  for (const { id } of await store.find('deliveries', { status: 'PENDING' })) {
    const claimed = await store.transaction(async (tx) => {
      const d = await tx.get('deliveries', id);
      if (d?.status !== 'PENDING' || !senders[d.channel] || (d.attempts > 0 && now().getTime() - Date.parse(d.updatedAt) < 60_000 * 2 ** d.attempts)) return null;
      await tx.update('deliveries', id, { status: 'SENDING', attempts: d.attempts + 1, updatedAt: now().toISOString() });
      return { d: { ...d, attempts: d.attempts + 1 }, n: (await tx.get('notifications', d.notificationId)) as Notification };
    });
    if (!claimed) continue;
    const { d, n } = claimed;
    try { await senders[d.channel]!.send({ recipient: d.recipient, title: n.title, body: n.body }); }
    catch (e) {
      const known = e instanceof DeliveryError;
      await patch(id, { status: known && e.retry && d.attempts < MAX_ATTEMPTS ? 'PENDING' : 'FAILED', error: known ? e.message : 'Nieznany błąd wysyłki' });
      continue;
    }
    await patch(id, { status: 'SENT', error: null });
  }
}

/** Bez polskich znaków jeden SMS mieści 160 znaków zamiast 70, więc kosztuje mniej. */
export const plainText = (s: string) => s.replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFD').replace(/\p{M}/gu, '').replace(/[„”]/g, '"').replace(/\u00a0/g, ' ').replace(/[^\n\x20-\x7e]/g, '');
