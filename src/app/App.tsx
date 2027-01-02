import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { ServiceError } from '../backend/errors';
import type { BikeRepository } from '../data/repository';
import { useQuery } from '../data/query';
import { BICYCLE_TYPE_LABELS, type BicycleOverview, type Permission } from '../domain/entities';
import { VISIT_GAP_MS } from '../domain/stats';
import { BicycleExplorer, downloadFile } from '../ui/BicycleExplorer';
import type { Notify, SaveFile } from '../ui/context';
import { Icon, type IconName } from '../ui/Icon';
import { Logo } from '../ui/Logo';
import { ErrorNote, Skeleton } from '../ui/primitives';
import { AccountMenu } from './Account';
import { demoBackend, httpBackend, type AppBackend } from './backend';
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
  stats: lazy(() => import('./pages/Stats').then((m) => ({ default: m.StatsPage }))),
};
const NAV: [View, string, IconName, Permission?][] = [
  ['bike', 'Rower', 'bike'], ['calendar', 'Kalendarz', 'calendar'], ['estimates', 'Kosztorysy', 'bill'], ['passport', 'Paszport', 'passport'], ['loyalty', 'Pieczątki', 'card'], ['clients', 'Klienci', 'users', 'shop:manage'], ['shop', 'Serwis', 'gear', 'shop:manage'], ['stats', 'Pulpit', 'chart', 'shop:manage'],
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

const DEMO_KEY = 'dane-demo';
/** Przeglądarka może blokować pamięć strony. Wtedy odświeżenie po prostu wyłącza dane demo. */
const remembered = { get: () => { try { return sessionStorage.getItem(DEMO_KEY) === '1'; } catch { return false; } }, set: (on: boolean) => { try { if (on) sessionStorage.setItem(DEMO_KEY, '1'); else sessionStorage.removeItem(DEMO_KEY); } catch { /* bez pamięci */ } } };
/** Przełącznik istnieje tylko obok prawdziwej bazy. Dane demo żyją wtedy w pamięci tej karty i nie wysyłają nic na serwer. */
export interface DemoSwitch { on: boolean; set(on: boolean): void }

/** `real` podaje platforma, która sama obsługuje serwer. Bez niego decyduje tryb budowania. */
export function App({ real }: { real?: AppBackend }) {
  const server = useMemo(() => real ?? (HTTP ? httpBackend(import.meta.env.VITE_API_URL || '/api') : null), [real]);
  const [demo, setDemo] = useState(() => !server || remembered.get());
  const [backend, setBackend] = useState<AppBackend | null>(demo ? null : server);
  useEffect(() => {
    if (!demo) { setBackend(server); return; }
    let live = true;
    void demoBackend(server ? 'serwisant' : query.get('rola')).then((b) => { if (live) setBackend(b); });
    return () => { live = false; };
  }, [demo, server]);
  const change = useMemo<DemoSwitch | undefined>(() => server ? { on: demo, set: (on) => { remembered.set(on); setBackend(null); setDemo(on); } } : undefined, [server, demo]);
  return backend && <Entry key={backend.demo ? 'demo' : 'real'} backend={backend} demoSwitch={change} />;
}

function DemoToggle({ value: d }: { value: DemoSwitch }) {
  return <button type="button" role="switch" className="demo-switch" aria-checked={d.on} title={d.on ? 'Wróć do prawdziwych danych serwisu' : 'Pokaż zmyślonych klientów do ćwiczeń. Prawdziwe dane zostaną nietknięte.'} onClick={() => d.set(!d.on)}><span>Dane demo</span><i aria-hidden="true" /></button>;
}

function Entry({ backend, demoSwitch }: { backend: AppBackend; demoSwitch?: DemoSwitch }) {
  const [round, setRound] = useState(0);
  const again = useCallback(() => setRound((n) => n + 1), []);
  const connection = useQuery(`connect/${round}`, async () => ({ repository: await backend.connect() }));
  if (connection.state === 'error') return <div className="explorer-message"><ErrorNote error={connection.error} onRetry={connection.retry} /></div>;
  if (!connection.data) return null;
  return connection.data.repository ? <Shell key={round} backend={backend} repository={connection.data.repository} onAgain={again} demoSwitch={demoSwitch} /> : <>{demoSwitch?.on && <div className="demo-bar"><p>Ćwiczysz na danych demonstracyjnych.</p><DemoToggle value={demoSwitch} /></div>}<Landing backend={backend} onEnter={again} /></>;
}

/** Serwis bez żadnego roweru: serwisant może dodać pierwszego klienta i ustawić dane firmy. */
const NO_BIKE: BicycleOverview = { bicycle: { id: '', customerId: '', number: '', brand: '', model: '', type: 'city-bike', serialNumber: null, frameNumber: null, year: null, mileage: 0, model3DId: null }, customerName: '' };
const WITHOUT_BIKE: readonly View[] = ['calendar', 'clients', 'shop', 'stats'];

const viewFromHash = (): View => (Object.keys(VIEWS) as View[]).find((v) => `#${VIEWS[v]}` === location.hash) ?? 'bike';

function Shell({ backend, repository, onAgain, demoSwitch }: { backend: AppBackend; repository: BikeRepository; onAgain: () => void; demoSwitch?: DemoSwitch }) {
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
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === 'visible') notices.retry(); }, 60_000); return () => clearInterval(t); });
  const expired = [session, bikes, notices].some((q) => q.error instanceof ServiceError && q.error.code === 'UNAUTHENTICATED');
  useEffect(() => { if (expired) onAgain(); }, [expired, onAgain]);

  // Serwer liczy najwyżej jedno wejście na pół godziny. Błąd pomiaru nie może przeszkodzić klientowi.
  const isClient = session.data?.user.role === 'client';
  useEffect(() => {
    if (!isClient) return;
    let sent = 0;
    const count = () => { if (document.visibilityState !== 'visible' || Date.now() - sent < VISIT_GAP_MS) return; sent = Date.now(); repository.recordVisit().catch(() => {}); };
    count();
    document.addEventListener('visibilitychange', count);
    return () => document.removeEventListener('visibilitychange', count);
  }, [isClient, repository]);

  const go = useCallback((v: View) => { setView(v); if (viewFromHash() !== v) location.hash = VIEWS[v]; }, []);
  const open = useCallback<AppData['open']>((v, o) => { if (o?.bicycleId) setPicked(o.bicycleId); setPart(o?.componentId); setIntent(o?.intent ?? null); go(v); }, [go]);
  const s = session.data;
  const found = bikes.data?.find((b) => b.bicycle.id === picked) ?? bikes.data?.[0];
  const empty = bikes.data?.length === 0 && Boolean(s?.permissions.includes('shop:manage'));
  const current = found ?? (empty ? NO_BIKE : undefined);
  const app = useMemo((): AppData | null => s && current ? { repository, session: s, overview: current, demo: Boolean(backend.demo), can: (p) => s.permissions.includes(p), version, refresh, notify, saveFile, intent, open } : null, [s, current, repository, backend, version, refresh, notify, intent, open]);
  const items = NAV.filter(([v, , , p]) => (!p || s?.permissions.includes(p)) && (!empty || WITHOUT_BIKE.includes(v)));
  const shown = items.some(([v]) => v === view) ? view : empty ? 'clients' : 'bike';
  const Page = shown === 'bike' ? null : pages[shown];
  const waiting = (v: View) => (v === 'estimates' || v === 'calendar' ? notices.data?.filter((n) => !n.readAt && n.view === v).length ?? 0 : 0);
  const failed = session.state === 'error' ? session : bikes.state === 'error' ? bikes : null;
  const leave = useCallback(() => { history.replaceState(null, '', location.pathname); onAgain(); }, [onAgain]);
  async function swap(role: 'client' | 'technician') { const d = backend.demo![role]; await backend.account.login(d.login, d.password); onAgain(); }

  const body = (
    <div className="app">
      <header className="topbar">
        <h1><Logo /></h1>
        {found && <label className="bike-picker"><span className="sr-only">Rower</span><select id="bike" value={found.bicycle.id} onChange={(e) => { setPart(undefined); setPicked(e.target.value); }}>{[...Map.groupBy(bikes.data!, (x) => x.bicycle.type)].map(([type, list]) => <optgroup key={type} label={BICYCLE_TYPE_LABELS[type]}>{list.map(({ bicycle: b, customerName }) => <option key={b.id} value={b.id}>{b.brand} {b.model}{s?.user.role === 'technician' ? `, ${customerName}` : ''}</option>)}</optgroup>)}</select></label>}
        {/* Przełącznik sam mówi, że dane są demonstracyjne. */}
        {demoSwitch && (demoSwitch.on || s?.permissions.includes('shop:manage')) && <DemoToggle value={demoSwitch} />}
        {backend.demo && !demoSwitch && <p className="demo-badge" title="Osoby, rowery i wpisy są zmyślone. Model 3D jest poglądowy i nie przedstawia żadnej marki.">Dane demonstracyjne</p>}
        <div className="topbar-end">
          {backend.demo && s && <div className="segmented role" role="group" aria-label="Panel">{([['client', 'Klient'], ['technician', 'Serwisant']] as const).map(([r, label]) => <button key={r} type="button" aria-pressed={s.user.role === r} onClick={() => { if (s.user.role !== r) void swap(r); }}>{label}</button>)}</div>}
          {app && <Bell list={notices.data ?? []} />}
          {s && <AccountMenu user={s.user} account={backend.account} notify={notify} onLeave={leave} />}
        </div>
      </header>
      {current && <nav className="views" aria-label="Widoki">{items.map(([v, label, icon]) => <button key={v} type="button" aria-current={v === shown ? 'page' : undefined} onClick={() => { setPart(undefined); setIntent(null); go(v); }}><Icon name={icon} /><span>{label}</span>{waiting(v) > 0 && <span className="badge"><span className="sr-only">Nowe: </span>{waiting(v)}</span>}</button>)}</nav>}
      <main>
        {failed?.error && !expired && <div className="explorer-message"><ErrorNote error={failed.error} onRetry={failed.retry} /></div>}
        {bikes.data?.length === 0 && !empty && <div className="explorer-message"><div className="note"><p className="note-title">Nie masz jeszcze rowerów</p><p>Serwis doda rower przy pierwszej wizycie.</p></div></div>}
        {app && !Page && <BicycleExplorer key={`${app.overview.bicycle.id}/${part ?? ''}`} repository={repository} session={app.session} bicycleId={app.overview.bicycle.id} saveFile={saveFile} demo={app.demo} initialComponentId={part} onChange={refresh} onOrderModel={() => open('passport', { intent: 'model' })} />}
        {app && Page && <Suspense fallback={<div className="page"><div className="page-inner"><Skeleton lines={6} /></div></div>}><Page key={WITHOUT_BIKE.includes(shown) ? shown : `${shown}/${app.overview.bicycle.id}`} /></Suspense>}
        <div className="toast-region" role="status" aria-live="polite">{toast && <div key={toast.n} className="toast glass" data-tone={toast.tone}>{toast.text}<button type="button" className="icon-button" aria-label="Zamknij komunikat" onClick={() => setToast(null)}><Icon name="close" size={16} /></button></div>}</div>
      </main>
    </div>
  );
  return <AppContext value={app}>{body}</AppContext>;
}
