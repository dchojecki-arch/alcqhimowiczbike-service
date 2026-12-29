import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ServiceError } from '../backend/errors';
import type { BikeRepository } from '../data/repository';
import { toServiceError, useQuery } from '../data/query';
import { BICYCLE_TYPE_LABELS, type Permission } from '../domain/entities';
import { BicycleExplorer, downloadFile } from '../ui/BicycleExplorer';
import type { Notify, SaveFile } from '../ui/context';
import { Icon, type IconName } from '../ui/Icon';
import { Logo } from '../ui/Logo';
import { ErrorNote, Skeleton } from '../ui/primitives';
import { AccountMenu } from './Account';
import { httpBackend, type AppBackend } from './backend';
import { DataSwitch } from './DataSwitch';
import { AppContext, VIEWS, type AppData, type Intent, type View } from './context';
import { Landing } from './Landing';
import { Bell } from './Notifications';

const pages = {
  calendar: lazy(() => import('./pages/Calendar').then((m) => ({ default: m.CalendarPage }))),
  estimates: lazy(() => import('./pages/Estimates').then((m) => ({ default: m.EstimatesPage }))),
  passport: lazy(() => import('./pages/Passport').then((m) => ({ default: m.PassportPage }))),
  loyalty: lazy(() => import('./pages/Loyalty').then((m) => ({ default: m.LoyaltyPage }))),
  clients: lazy(() => import('./pages/Clients').then((m) => ({ default: m.ClientsPage }))),
  shop: lazy(() => import('./pages/Shop').then((m) => ({ default: m.ShopPage }))),
};
const NAV: [View, string, IconName, Permission?][] = [
  ['bike', 'Rower', 'bike'], ['calendar', 'Kalendarz', 'calendar'], ['estimates', 'Kosztorysy', 'bill'], ['passport', 'Paszport', 'passport'], ['loyalty', 'Pieczątki', 'card'], ['clients', 'Klienci', 'users', 'shop:manage'], ['shop', 'Serwis', 'gear', 'shop:manage'],
];

interface ArtifactRuntime { use(name: 'downloads'): Promise<{ save(file: { filename: string; data: Blob }): Promise<unknown> }> }
/** Podgląd w claude.ai blokuje zwykłe pobieranie, więc korzysta z własnej funkcji zapisu. */
const saveFile: SaveFile = async (filename, blob) => {
  const host = (globalThis as { claude?: ArtifactRuntime }).claude;
  if (host?.use) { try { await (await host.use('downloads')).save({ filename, data: blob }); return; } catch { /* brak zgody hosta, zostaje zwykłe pobieranie */ } }
  await downloadFile(filename, blob);
};

const HTTP = import.meta.env.VITE_DATA_MODE === 'http';
const query = new URLSearchParams(location.search);

export function App() {
  const [backend, setBackend] = useState<AppBackend | null>(null);
  useEffect(() => { if (HTTP) setBackend(httpBackend(import.meta.env.VITE_API_URL || '/api')); else void import('./localBackend').then((m) => m.localBackend(query.get('rola'))).then(setBackend); }, []);
  return backend && <Entry backend={backend} />;
}

function Entry({ backend }: { backend: AppBackend }) {
  const [round, setRound] = useState(0);
  const again = useCallback(() => setRound((n) => n + 1), []);
  const connection = useQuery(`connect/${round}`, async () => ({ repository: await backend.connect() }));
  if (connection.state === 'error') return <div className="explorer-message"><ErrorNote error={connection.error} onRetry={connection.retry} /></div>;
  if (!connection.data) return null;
  return connection.data.repository ? <Shell key={round} backend={backend} repository={connection.data.repository} onAgain={again} /> : <Landing backend={backend} onEnter={again} />;
}

const viewFromHash = (): View => (Object.keys(VIEWS) as View[]).find((v) => `#${VIEWS[v]}` === location.hash) ?? 'bike';

function Shell({ backend, repository, onAgain }: { backend: AppBackend; repository: BikeRepository; onAgain: () => void }) {
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const session = useQuery('session', () => repository.getSession());
  const bikes = useQuery(session.data && 'bikes', () => repository.listBicycles(), version);
  const notices = useQuery(session.data && 'notices', () => repository.listNotifications(), version);
  const [picked, setPicked] = useState<string | null>(() => query.get('rower'));
  const [view, setView] = useState(viewFromHash);
  const [part, setPart] = useState<string | undefined>();
  const [intent, setIntent] = useState<Intent | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error'; n: number } | null>(null);
  const notify = useCallback<Notify>((text, tone = 'info') => setToast((t) => ({ text, tone, n: (t?.n ?? 0) + 1 })), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.tone === 'error' ? 9000 : 4500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { const f = () => setView(viewFromHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  // Klient widzi nowy kosztorys bez odświeżania strony, a wygasła sesja wraca do logowania.
  const data = backend.data;
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === 'visible') notices.retry(); }, 60_000); return () => clearInterval(t); });
  // Własne dane mogły się zmienić na innym urządzeniu.
  useEffect(() => {
    if (!data?.own) return;
    const pull = () => { if (document.visibilityState === 'visible') void data.sync().then((changed) => { if (changed) refresh(); }, () => undefined); };
    const t = setInterval(pull, 60_000);
    document.addEventListener('visibilitychange', pull);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', pull); };
  }, [data, refresh]);
  const expired = [session, bikes, notices].some((q) => q.error instanceof ServiceError && q.error.code === 'UNAUTHENTICATED');
  useEffect(() => { if (expired) onAgain(); }, [expired, onAgain]);

  const go = useCallback((v: View) => { setView(v); if (viewFromHash() !== v) location.hash = VIEWS[v]; }, []);
  const open = useCallback<AppData['open']>((v, o) => { if (o?.bicycleId) setPicked(o.bicycleId); setPart(o?.componentId); setIntent(o?.intent ?? null); go(v); }, [go]);
  const current = bikes.data?.find((b) => b.bicycle.id === picked) ?? bikes.data?.[0];
  const s = session.data;
  const app = useMemo((): AppData | null => s && bikes.data && (current || s.permissions.includes('shop:manage')) ? { repository, session: s, overview: current ?? null, demo: data ? !data.own : false, can: (p) => s.permissions.includes(p), version, refresh, notify, saveFile, intent, open } : null, [s, bikes.data, current, repository, data, version, refresh, notify, intent, open]);
  // Bez żadnego roweru serwisant ma tylko ekrany, na których doda pierwszego klienta i ustawi firmę.
  const items = NAV.filter(([, , , p]) => (p ? s?.permissions.includes(p) : current));
  const shown = items.some(([v]) => v === view) ? view : current ? 'bike' : 'clients';
  const Page = shown === 'bike' ? null : pages[shown];
  const waiting = (v: View) => (v === 'estimates' || v === 'calendar' ? notices.data?.filter((n) => !n.readAt && n.view === v).length ?? 0 : 0);
  const failed = session.state === 'error' ? session : bikes.state === 'error' ? bikes : null;
  const leave = useCallback(() => { history.replaceState(null, '', location.pathname); onAgain(); }, [onAgain]);
  async function swap(role: 'client' | 'technician') { try { await data!.enter(role, current?.bicycle.id); onAgain(); } catch (e) { notify(toServiceError(e).message, 'error'); } }
  async function change(own: boolean) { try { await data!.use(own); if (s?.user.role === 'technician') await data!.enter('technician'); onAgain(); } catch (e) { notify(toServiceError(e).message, 'error'); } }

  const body = (
    <div className="app">
      <header className="topbar">
        <h1><Logo /></h1>
        {current && <label className="bike-picker"><span className="sr-only">Rower</span><select id="bike" value={current.bicycle.id} onChange={(e) => { setPart(undefined); setPicked(e.target.value); }}>{[...Map.groupBy(bikes.data!, (x) => x.bicycle.type)].map(([type, list]) => <optgroup key={type} label={BICYCLE_TYPE_LABELS[type]}>{list.map(({ bicycle: b, customerName }) => <option key={b.id} value={b.id}>{b.brand} {b.model}{s?.user.role === 'technician' ? `, ${customerName}` : ''}</option>)}</optgroup>)}</select></label>}
        {data && <DataSwitch data={data} onChange={change} />}
        <div className="topbar-end">
          {data && s && (current || !data.own) && <div className="segmented role" role="group" aria-label="Panel">{([['client', 'Klient'], ['technician', 'Serwisant']] as const).map(([r, label]) => <button key={r} type="button" aria-pressed={s.user.role === r} onClick={() => { if (s.user.role !== r) void swap(r); }}>{label}</button>)}</div>}
          {app && <Bell list={notices.data ?? []} />}
          {s && <AccountMenu user={s.user} account={backend.account} notify={notify} onLeave={leave} data={data} onData={change} />}
        </div>
      </header>
      {app && <nav className="views" aria-label="Widoki">{items.map(([v, label, icon]) => <button key={v} type="button" aria-current={v === shown ? 'page' : undefined} onClick={() => { setPart(undefined); setIntent(null); go(v); }}><Icon name={icon} /><span>{label}</span>{waiting(v) > 0 && <span className="badge"><span className="sr-only">Nowe: </span>{waiting(v)}</span>}</button>)}</nav>}
      <main>
        {failed?.error && !expired && <div className="explorer-message"><ErrorNote error={failed.error} onRetry={failed.retry} /></div>}
        {bikes.data?.length === 0 && s && !app && <div className="explorer-message"><div className="note"><p className="note-title">Nie masz jeszcze rowerów</p><p>Serwis doda rower przy pierwszej wizycie.</p></div></div>}
        {app?.overview && !Page && <BicycleExplorer key={`${app.overview.bicycle.id}/${part ?? ''}`} repository={repository} session={app.session} bicycleId={app.overview.bicycle.id} saveFile={saveFile} demo={app.demo} initialComponentId={part} onChange={refresh} />}
        {app && Page && <Suspense fallback={<div className="page"><div className="page-inner"><Skeleton lines={6} /></div></div>}><Page key={shown === 'clients' || shown === 'shop' || shown === 'calendar' ? shown : `${shown}/${app.overview?.bicycle.id}`} /></Suspense>}
        <div className="toast-region" role="status" aria-live="polite">{toast && <div key={toast.n} className="toast glass" data-tone={toast.tone}>{toast.text}<button type="button" className="icon-button" aria-label="Zamknij komunikat" onClick={() => setToast(null)}><Icon name="close" size={16} /></button></div>}</div>
      </main>
    </div>
  );
  return <AppContext value={app}>{body}</AppContext>;
}
