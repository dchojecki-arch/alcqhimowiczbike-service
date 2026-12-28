import { describe, expect, it } from 'vitest';
import { createBikeService } from '../src/backend/bikeService';
import { CLIENT, memoryStore, NOW, TECH } from '../src/test/fixtures';
import { activeChannels, DeliveryError, runDeliveries, type OutsideMessage, type Sender } from './deliveries';
import { brevo, sendersFromEnv, smsApi } from './senders';

const message = { bicycleId: 'bic_mtb', title: 'Część dotarła', body: 'Zapraszamy na montaż.' };
async function setup(sms: Sender | null) {
  const store = await memoryStore();
  const senders = sms ? { SMS: sms } : {};
  const s = createBikeService({ store, now: () => NOW, channels: activeChannels(senders), passwordIterations: 1000, resolveManifestUrl: () => null });
  await s.saveCustomer(TECH, { id: 'cus_anna', name: 'Anna Nowak', phone: '600 100 200', email: 'klient@example.com' });
  return { store, s, run: (minutes = 0) => runDeliveries({ store, senders, now: () => new Date(NOW.getTime() + minutes * 60_000) }), list: () => s.listDeliveries(TECH, 'bic_mtb') };
}

describe('wysyłka SMS i e-mail', () => {
  it('bez dostawcy nic nie trafia do kolejki, a powiadomienie w aplikacji zostaje', async () => {
    const { s, list } = await setup(null);
    await s.sendMessage(TECH, message);
    expect(s.getChannels(TECH)).toEqual({ SMS: false, EMAIL: false });
    expect(await list()).toEqual([]);
    expect((await s.listNotifications(CLIENT))[0]).toMatchObject({ title: 'Część dotarła' });
  });

  it('wysyła raz, tylko podłączonym kanałem, także przy dwóch serwerach naraz', async () => {
    const sent: OutsideMessage[] = [];
    const { s, run, list } = await setup({ send: async (m) => { sent.push(m); } });
    await s.sendMessage(TECH, message);
    await Promise.all([run(), run()]);
    expect(sent).toEqual([{ recipient: '+48600100200', title: message.title, body: message.body }]);
    expect(await list()).toMatchObject([{ channel: 'SMS', status: 'SENT', title: message.title }]);
  });

  it('chwilową awarię ponawia z przerwą, a trwały błąd pokazuje serwisantowi', async () => {
    let fail: Error | null = new DeliveryError('Brak połączenia z dostawcą', true);
    const { s, run, list } = await setup({ send: async () => { if (fail) throw fail; } });
    await s.sendMessage(TECH, message);
    await run(); await run();
    expect(await list()).toMatchObject([{ status: 'PENDING', attempts: 1, error: 'Brak połączenia z dostawcą' }]);
    fail = null;
    await run(3);
    expect(await list()).toMatchObject([{ status: 'SENT', attempts: 2, error: null }]);
    fail = new DeliveryError('SMSAPI odrzuciło wiadomość (kod 13)', false);
    await s.sendMessage(TECH, message);
    await run();
    expect((await list()).some((d) => d.status === 'FAILED' && d.error?.includes('kod 13'))).toBe(true);
  });

  it('przerwanej wysyłki nie powtarza', async () => {
    const { s, store, run, list } = await setup({ send: async () => { throw new Error('nie powinno się wywołać'); } });
    await s.sendMessage(TECH, message);
    await store.update('deliveries', (await list())[0]!.id, { status: 'SENDING' });
    await run(11);
    expect(await list()).toMatchObject([{ status: 'FAILED', attempts: 0 }]);
  });

  it('przypomnienie o przeglądzie wychodzi bez otwierania aplikacji i tylko raz', async () => {
    const { s, list } = await setup({ send: async () => undefined });
    await s.remindAllInspections(); await s.remindAllInspections();
    expect((await list()).filter((d) => d.title === 'Zbliża się przegląd gwarancyjny')).toHaveLength(1);
  });

  it('SMSAPI: token w nagłówku, tekst bez polskich znaków, błąd w treści odpowiedzi', async () => {
    let call: { url: string; init: RequestInit } | null = null;
    let answer: unknown = { count: 1, list: [{ status: 'QUEUE' }] };
    const sender = smsApi({ token: 'tajny', from: 'Serwis', appUrl: 'https://app.example', fetchImpl: async (url, init) => { call = { url: String(url), init: init! }; return Response.json(answer); } });
    await sender.send({ recipient: '+48600100200', title: 'Część dotarła', body: 'ż'.repeat(500) });
    const body = call!.init.body as URLSearchParams;
    expect(call!.url).toBe('https://api.smsapi.pl/sms.do');
    expect(String(body)).not.toContain('tajny');
    expect(body.get('to')).toBe('48600100200');
    expect(body.get('message')).toMatch(/^Czesc dotarla\. z+\.\.\. https:\/\/app\.example$/);
    expect(body.get('message')!.length).toBeLessThanOrEqual(306);
    answer = { error: 103, message: 'Insufficient credits' };
    await expect(sender.send(message as never)).rejects.toBeTruthy();
    await expect(sender.send({ recipient: '+48600100200', title: 'a', body: 'b' })).rejects.toMatchObject({ retry: false, message: expect.stringContaining('103') });
  });

  it('Brevo: przeciążenie można ponowić, a zły klucz nie', async () => {
    let status = 201;
    const sender = brevo({ apiKey: 'k', from: 'serwis@example.com', name: 'Serwis', appUrl: 'https://app.example', fetchImpl: async () => Response.json({}, { status }) });
    const m = { recipient: 'a@example.com', title: 'T', body: 'B' };
    await sender.send(m);
    status = 503; await expect(sender.send(m)).rejects.toMatchObject({ retry: true });
    status = 401; await expect(sender.send(m)).rejects.toMatchObject({ retry: false });
  });

  it('niepełne ustawienia zatrzymują start zamiast udawać, że kanał działa', () => {
    expect(activeChannels(sendersFromEnv({ APP_URL: 'https://app.example' }, 'S'))).toEqual({ SMS: false, EMAIL: false });
    expect(() => sendersFromEnv({ SMSAPI_TOKEN: 'x' }, 'S')).toThrow(/SMSAPI_SENDER, APP_URL/);
  });
});
