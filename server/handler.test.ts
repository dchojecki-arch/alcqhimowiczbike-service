import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAuth } from '../src/backend/auth';
import { createBikeService } from '../src/backend/bikeService';
import type { Store } from '../src/backend/store';
import { DEMO_LOGINS } from '../src/data/demo';
import { createHttpAccount, createHttpRepository } from '../src/data/repositories';
import { entry, memoryStore, modelData, NOW, PNG } from '../src/test/fixtures';
import { createHandler } from './handler';
import { diskPhotos } from './photoFiles';

let store: Store;
let handle: (r: Request) => Promise<Response>;
let cookies: Record<string, string>;
const onError = vi.fn();
beforeEach(async () => {
  store = await memoryStore();
  const photos = diskPhotos(await mkdtemp(join(tmpdir(), 'photos-')));
  handle = createHandler({ service: createBikeService({ store, photos, now: () => NOW, resolveManifestUrl: () => null }), photos, auth: createAuth({ store, now: () => NOW }), secureCookies: true, onError });
  cookies = {};
  for (const [id, login] of [['usr_tech', DEMO_LOGINS.technician], ['usr_client', DEMO_LOGINS.client]] as const) cookies[id] = (await signIn(login)).headers.get('set-cookie')!.split(';')[0]!;
});
const signIn = (body: unknown) => handle(new Request('http://x/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
const repo = (user: string) => createHttpRepository('http://x/api', (url, init) => handle(new Request(url as string, { ...init, headers: { ...(init?.headers as Record<string, string>), cookie: cookies[user]! } })));
const raw = (path: string, init: RequestInit = {}, user = 'usr_tech') => handle(new Request(`http://x/api${path}`, { ...init, headers: { cookie: cookies[user] ?? '', ...(init.headers as Record<string, string>) } }));

describe('serwer HTTP', () => {
  it('przechodzi pełną ścieżkę serwisanta przez repozytorium przeglądarki', async () => {
    const r = repo('usr_tech');
    const saved = await r.createComponentServiceEntry(entry());
    await r.uploadComponentPhoto({ bicycleId: 'bic_mtb', componentId: 'cassette', serviceOrderId: null, historyEntryId: saved.id, category: 'AFTER', description: '', image: PNG, thumbnail: PNG });
    const [h] = await repo('usr_client').getComponentHistory('bic_mtb', 'cassette');
    expect(h!.photos).toHaveLength(1);
    const image = await raw(h!.photos[0]!.imageUrl.replace('/api', ''), {}, 'usr_client');
    expect(image.headers.get('content-type')).toBe('image/png');
    expect((await raw(h!.photos[0]!.imageUrl.replace('/api', ''), {}, 'brak')).status).toBe(401);
  });
  it('plik modelu 3D dostaje tylko właściciel roweru i serwis, a po cofnięciu wpłaty nikt', async () => {
    const tech = repo('usr_tech'), glb = await modelData();
    await tech.changeModelOrder({ bicycleId: 'bic_mtb', action: 'PAY' });
    await tech.uploadModel({ bicycleId: 'bic_mtb', file: glb });
    const url = (await repo('usr_client').getBicycleModel('bic_mtb')).ownModelUrl!.replace('/api', '');
    const file = await raw(url, {}, 'usr_client');
    expect([file.status, file.headers.get('content-type'), file.headers.get('cache-control')]).toEqual([200, 'model/gltf-binary', 'private, max-age=3600']);
    expect(Buffer.from(await file.arrayBuffer()).toString('base64')).toBe(glb.split(',')[1]);
    expect((await raw(url, {}, 'brak')).status).toBe(401);
    expect((await raw(url.replace(/[^/]+$/, 'inny-plik'), {}, 'usr_client')).status).toBe(404);
    // Ten rower należy do innego klienta, więc nie pomaga nawet znajomość adresu.
    await store.update('bicycles', 'bic_mtb', { customerId: 'cus_piotr' });
    expect((await raw(url, {}, 'usr_client')).status).toBe(404);
    await store.update('bicycles', 'bic_mtb', { customerId: 'cus_anna' });
    await tech.changeModelOrder({ bicycleId: 'bic_mtb', action: 'CANCEL' });
    expect((await raw(url)).status).toBe(404);
  });
  it('bez sesji i z podrobionym ciasteczkiem odpowiada 401', async () => {
    expect((await raw('/bicycles', {}, 'brak')).status).toBe(401);
    expect((await raw('/bicycles', { headers: { cookie: `bike_session=${'0'.repeat(64)}` } })).status).toBe(401);
  });
  it('przekazuje kod błędu i pola do interfejsu', async () => {
    await expect(repo('usr_client').createComponentServiceEntry(entry())).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(repo('usr_client').getServiceBook('bic_road')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(repo('usr_tech').createComponentServiceEntry(entry({ mileage: 1 }))).rejects.toMatchObject({ code: 'INVALID', fields: { mileage: expect.any(String) } });
  });
  it('odrzuca zapis bez JSON, z obcej strony i zbyt duży', async () => {
    const body = JSON.stringify({ bicycleId: 'bic_mtb', componentId: 'chain', kind: 'WEAR', description: 'Opis problemu' });
    expect((await raw('/issues', { method: 'POST', headers: { 'content-type': 'text/plain' }, body })).status).toBe(422);
    expect((await raw('/issues', { method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' }, body })).status).toBe(403);
    expect((await raw('/issues', { method: 'POST', headers: { 'content-type': 'application/json' }, body: `"${'x'.repeat(19 * 1024 * 1024)}"` })).status).toBe(422);
  });
  it('nie zdradza szczegółów błędu wewnętrznego', async () => {
    vi.spyOn(store, 'find').mockRejectedValueOnce(new Error('hasło do bazy'));
    const r = await raw('/bicycles');
    expect(r.status).toBe(503);
    expect(await r.text()).not.toContain('hasło');
    expect(onError).toHaveBeenCalled();
  });
  it('zgłasza czytelny błąd przy braku sieci', async () => {
    await expect(createHttpRepository('/api', () => Promise.reject(new TypeError('x'))).listBicycles()).rejects.toMatchObject({ code: 'UNAVAILABLE', message: expect.stringContaining('Brak połączenia') });
  });

  it('ekran przed logowaniem nie wymaga konta i nie zdradza ustawień wewnętrznych', async () => {
    const r = await raw('/shop', {}, 'brak');
    expect(r.status).toBe(200);
    expect(Object.keys(await r.json() as object)).not.toContain('loyalty');
    expect((await raw('/settings', {}, 'brak')).status).toBe(401);
  });
  it('ciasteczko sesji jest niedostępne dla skryptów, a wylogowanie unieważnia je na serwerze', async () => {
    expect((await signIn(DEMO_LOGINS.client)).headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Strict; Path=\/; Max-Age=\d+; Secure/);
    expect((await raw('/auth/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }, 'usr_client')).status).toBe(200);
    expect((await raw('/bicycles', {}, 'usr_client')).status).toBe(401);
  });
  it('błędne hasło daje komunikat w formularzu, a hasło nie wraca w odpowiedzi', async () => {
    const account = createHttpAccount('http://x/api', (url, init) => handle(new Request(url as string, init)));
    await expect(account.login('KL-100001', 'zle-haslo')).rejects.toMatchObject({ code: 'UNAUTHENTICATED', message: 'Numer lub hasło się nie zgadza.' });
  });
});
