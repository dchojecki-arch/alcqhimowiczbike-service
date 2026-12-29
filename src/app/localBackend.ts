import { createAuth, type Auth } from '../backend/auth';
import { createBikeService, type BikeService } from '../backend/bikeService';
import { ServiceError } from '../backend/errors';
import { emptySnapshot, MemoryStore, type Store } from '../backend/store';
import { JournalStore, memoryJournal, type Journal } from '../data/journal';
import { createLocalRepository } from '../data/repositories';
import { DEFAULT_SETTINGS } from '../domain/shop';
import type { AppBackend, LocalData, Saved } from './backend';
import { browserJournal, claudeJournal, claudePhotos, type ClaudeAssets, type ClaudeDb } from './journals';

const PREFERENCE = 'bike-service-dane';
const remembered = () => { try { return localStorage.getItem(PREFERENCE); } catch { return null; } };
const remember = (own: boolean) => { try { localStorage.setItem(PREFERENCE, own ? 'moje' : 'demo'); } catch { /* wybór nie przetrwa odświeżenia */ } };

interface Workspace { service: BikeService; auth: Auth; store: Store; saved: Saved; sync(): Promise<boolean>; clear?(): Promise<void> }
const manifestUrl = (model3DId: string) => `./models/bicycles/${encodeURIComponent(model3DId)}/manifest.json`;

/** Dane demonstracyjne żyją w pamięci karty i wracają do stanu początkowego po odświeżeniu. */
async function sampleWorkspace(): Promise<Workspace> {
  const [{ buildDemoSnapshot, DEMO_ITERATIONS }, { DEMO_PHOTOS }] = await Promise.all([import('../data/demo'), import('./demoPhotos')]);
  const store = new MemoryStore(await buildDemoSnapshot(DEMO_PHOTOS));
  return { store, saved: 'none', service: createBikeService({ store, passwordIterations: DEMO_ITERATIONS, resolveManifestUrl: manifestUrl }), auth: createAuth({ store, iterations: DEMO_ITERATIONS }), sync: async () => false };
}

type ClaudeHost = { use(name: string): Promise<unknown> };
/** Prywatna wersja w Claude ma ten znacznik. Bez bazy pokazuje błąd, a nie po cichu gubi dane. */
const PRIVATE = () => document.querySelector('meta[name=app-storage]')?.getAttribute('content') === 'claude';

/** Własne dane zaczynają się od samych ustawień firmy. Klienci, rowery i wpisy powstają dopiero w aplikacji. */
async function ownWorkspace(): Promise<Workspace> {
  const base = emptySnapshot();
  base.users = [{ id: 'usr_serwis', name: 'Serwis', role: 'technician', customerId: null }];
  base.settings = [{ id: 'shop', data: DEFAULT_SETTINGS }];
  let journal: Journal | null, saved: Saved, assets: Promise<ClaudeAssets | null> = Promise.resolve(null);
  if (PRIVATE()) {
    const host = (globalThis as { claude?: ClaudeHost }).claude;
    const db = await host?.use('db');
    if (!db) throw new ServiceError('UNAVAILABLE', 'Baza jest niedostępna. Zaloguj się w Claude na konto właściciela i otwórz aplikację ponownie.');
    journal = claudeJournal(db as ClaudeDb); assets = host!.use('assets') as Promise<ClaudeAssets | null>; saved = 'account';
  } else { journal = await browserJournal(); saved = journal ? 'browser' : 'none'; }
  const store = await JournalStore.open(base, journal ?? memoryJournal());
  return {
    store, saved, sync: () => store.sync(),
    service: createBikeService({ store, photos: saved === 'account' ? claudePhotos(assets) : undefined, resolveManifestUrl: manifestUrl }), auth: createAuth({ store }),
    async clear() {
      const photos = await store.find('photos', {});
      await store.reset();
      for (const url of photos.flatMap((p) => [p.imageUrl, p.thumbnailUrl])) if (url.startsWith('/_blob/')) await (await assets)?.delete(url.slice(7)).catch(() => undefined);
    },
  };
}

/** Prawdziwe reguły i logowanie działają w przeglądarce. Dane demonstracyjne i własne mają osobne magazyny. */
export async function localBackend(role: string | null): Promise<AppBackend> {
  const { DEMO_LOGINS, DEMO_USERS } = await import('../data/demo');
  const start = role === 'serwisant' ? 'technician' : role === 'klient' ? 'client' : null;
  // Link z gotową rolą zawsze pokazuje dane demonstracyjne.
  let own = !start && (remembered() ? remembered() === 'moje' : PRIVATE());
  let token: string | null = null;
  let sample: Promise<Workspace> | null = null, mine: Promise<Workspace> | null = null;
  let saved: Saved = 'none';
  const current = async () => {
    if (!own) return (sample ??= sampleWorkspace());
    try { const w = await (mine ??= ownWorkspace()); saved = w.saved; return w; } catch (e) { mine = null; throw e; }
  };
  const data: LocalData = {
    get own() { return own; }, get saved() { return saved; }, get logins() { return own ? null : DEMO_LOGINS; },
    async enter(as, bicycleId) {
      const { store, auth } = await current();
      const user = !own ? DEMO_USERS[as] : as === 'technician' ? (await store.find('users', { role: 'technician' }))[0] : (await store.find('users', { role: 'client', customerId: (await store.get('bicycles', bicycleId ?? ''))?.customerId ?? '' }))[0];
      if (!user) throw new ServiceError('NOT_FOUND', 'Najpierw dodaj klienta i jego rower.');
      token = (await auth.startSession(user)).token;
    },
    async use(next) {
      const before = own;
      own = next;
      try { await current(); } catch (e) { own = before; throw e; }
      token = null; remember(next);
    },
    async clear() { await (await current()).clear?.(); token = null; },
    sync: async () => (await current()).sync(),
  };
  if (start) await data.enter(start);
  return {
    data,
    account: {
      getShopInfo: async () => (await current()).service.getPublicInfo(),
      async login(login, password) { token = (await (await current()).auth.login({ login, password })).token; },
      async logout() { await (await current()).auth.logout(token); token = null; },
      async changePassword(input) { const { auth } = await current(); const user = await auth.authenticate(token); if (!user) throw new ServiceError('UNAUTHENTICATED', 'Zaloguj się ponownie.'); await auth.changePassword(user, input); token = null; },
    },
    async connect() { const { service, auth } = await current(); const user = await auth.authenticate(token); return user && createLocalRepository(service, user); },
  };
}
