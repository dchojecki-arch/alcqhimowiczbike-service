import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBikeService } from '../src/backend/bikeService';
import type { Store } from '../src/backend/store';
import { createHttpRepository } from '../src/data/repositories';
import { entry, memoryStore, NOW, PNG } from '../src/test/fixtures';
import { createDevAuth } from './devAuth';
import { createHandler } from './handler';
import { diskPhotos } from './photoFiles';

let store: Store;
let handle: (r: Request) => Promise<Response>;
let cookies: Record<string, string>;
const onError = vi.fn();
beforeEach(async () => {
  store = await memoryStore();
  const photos = diskPhotos(await mkdtemp(join(tmpdir(), 'photos-')));
  const auth = createDevAuth(store);
  handle = createHandler({ service: createBikeService({ store, photos, now: () => NOW, resolveManifestUrl: () => null }), photos, authenticate: auth.authenticate, onError });
  cookies = {};
  for (const id of ['usr_tech', 'usr_client']) {
    const r = await auth.login(new Request('http://x/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId: id }) }));
    cookies[id] = r.headers.get('set-cookie')!.split(';')[0]!;
  }
});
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
  it('bez sesji i z podrobionym ciasteczkiem odpowiada 401', async () => {
    expect((await raw('/bicycles', {}, 'brak')).status).toBe(401);
    expect((await raw('/bicycles', { headers: { cookie: cookies.usr_client!.replace('usr_client', 'usr_tech') } })).status).toBe(401);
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
});
