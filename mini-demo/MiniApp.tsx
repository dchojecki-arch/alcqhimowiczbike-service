import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppContext, type AppData, type Intent, type View } from '../src/app/context';
import { Bell } from '../src/app/Notifications';
import { CalendarPage } from '../src/app/pages/Calendar';
import { EstimatesPage } from '../src/app/pages/Estimates';
import { LoyaltyPage } from '../src/app/pages/Loyalty';
import { PassportPage } from '../src/app/pages/Passport';
import { useQuery } from '../src/data/query';
import type { BikeRepository } from '../src/data/repository';
import { BicycleExplorer, downloadFile } from '../src/ui/BicycleExplorer';
import type { Notify } from '../src/ui/context';
import { Icon, type IconName } from '../src/ui/Icon';
import { Logo } from '../src/ui/Logo';
import { ErrorNote } from '../src/ui/primitives';
import { createDemo, SHOWN, type Demo, type Role } from './backend';

type MiniView = Exclude<View, 'clients' | 'shop' | 'stats'>;
const NAV: [MiniView, string, IconName][] = [['bike', 'Rower', 'bike'], ['calendar', 'Kalendarz', 'calendar'], ['estimates', 'Kosztorysy', 'bill'], ['passport', 'Paszport', 'passport'], ['loyalty', 'Pieczątki', 'card']];
const PAGES = { calendar: CalendarPage, estimates: EstimatesPage, passport: PassportPage, loyalty: LoyaltyPage };
const ROLES: [Role, string][] = [['client', 'Klient'], ['technician', 'Serwisant']];

/** Ścieżka przez demo. Krok zalicza prawdziwa czynność w aplikacji, a nie samo kliknięcie w podpowiedź. */
type StepId = 'part' | 'accept' | 'finish' | 'stamp' | 'book';
const STEPS: { id: StepId; role: Role; view: MiniView; text: string }[] = [
  { id: 'part', role: 'client', view: 'bike', text: 'Obróć rower i kliknij część, żeby zobaczyć jej historię.' },
  { id: 'accept', role: 'client', view: 'estimates', text: 'Zaakceptuj jako klient kosztorys naprawy.' },
  { id: 'finish', role: 'technician', view: 'estimates', text: 'Przejdź na serwisanta i zakończ naprawę.' },
  { id: 'stamp', role: 'client', view: 'loyalty', text: 'Wróć do klienta i zobacz nową pieczątkę.' },
  { id: 'book', role: 'technician', view: 'calendar', text: 'Zapisz klienta na wizytę w kalendarzu.' },
];
const BY_CALL: Partial<Record<keyof BikeRepository, StepId>> = { getComponentDetails: 'part', decideEstimate: 'accept', completeEstimate: 'finish', saveAppointment: 'book' };

/** Repozytorium, które po udanej czynności zalicza krok. */
function watched(repository: BikeRepository, done: (id: StepId) => void): BikeRepository {
  return new Proxy(repository, {
    get(target, key: keyof BikeRepository) {
      const call = target[key] as (...a: unknown[]) => Promise<unknown>, step = BY_CALL[key];
      return step ? async (...a: unknown[]) => { const r = await call.apply(target, a); done(step); return r; } : call;
    },
  });
}

export function MiniApp() {
  const [round, setRound] = useState(0);
  const [demo, setDemo] = useState<Demo | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => { let live = true; setDemo(null); createDemo().then((d) => { if (live) setDemo(d); }, (e) => { if (live) setError(e); }); return () => { live = false; }; }, [round]);
  if (error) return <div className="explorer-message"><p>Nie udało się uruchomić demo. Odśwież stronę.</p></div>;
  return demo && <Shell key={round} demo={demo} onReset={() => setRound((n) => n + 1)} />;
}

function Shell({ demo, onReset }: { demo: Demo; onReset: () => void }) {
  const [role, setRole] = useState<Role>('client');
  const [view, setView] = useState<MiniView>('bike');
  const [picked, setPicked] = useState(SHOWN[0]!);
  const [part, setPart] = useState<string | undefined>();
  const [intent, setIntent] = useState<Intent | null>(null);
  const [done, setDone] = useState<ReadonlySet<StepId>>(new Set());
  const [guide, setGuide] = useState(true);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const finish = useCallback((id: StepId) => setDone((d) => (d.has(id) ? d : new Set(d).add(id))), []);
  const repository = useMemo(() => watched(demo.connect(role), finish), [demo, role, finish]);

  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error'; n: number } | null>(null);
  const notify = useCallback<Notify>((text, tone = 'info') => setToast((t) => ({ text, tone, n: (t?.n ?? 0) + 1 })), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.tone === 'error' ? 9000 : 4500); return () => clearTimeout(t); }, [toast]);

  const session = useQuery(`session/${role}`, () => repository.getSession());
  const bikes = useQuery(`bikes/${role}`, () => repository.listBicycles(), version);
  const notices = useQuery(`notices/${role}`, () => repository.listNotifications(), version);
  // Rower bez modelu pojawia się na liście tylko wtedy, gdy otwarto go z karty serwisowej.
  const listed = bikes.data?.filter(({ bicycle: b }) => SHOWN.includes(b.id) || (b.id === picked && view !== 'bike')) ?? [];
  const current = listed.find((b) => b.bicycle.id === picked) ?? listed[0];
  const s = session.data?.user.role === role ? session.data : undefined;

  const go = useCallback((v: MiniView, o?: { bicycleId?: string; componentId?: string; intent?: Intent }) => {
    if (o?.bicycleId) setPicked(o.bicycleId);
    setPart(o?.componentId); setIntent(o?.intent ?? null); setView(v);
  }, []);
  const open = useCallback<AppData['open']>((v, o) => go(v === 'clients' || v === 'shop' || v === 'stats' ? 'bike' : v, o), [go]);
  const enter = (r: Role) => { setToast(null); setPart(undefined); setIntent(null); setRole(r); };
  useEffect(() => { if (view === 'loyalty' && role === 'client' && done.has('finish')) finish('stamp'); }, [view, role, done, finish]);

  const app = useMemo((): AppData | null => s && current ? { repository, session: s, overview: current, demo: true, can: (p) => s.permissions.includes(p), version, refresh, notify, saveFile: downloadFile, intent, open } : null, [s, current, repository, version, refresh, notify, intent, open]);
  const Page = view === 'bike' ? null : PAGES[view];
  const waiting = (v: MiniView) => (v === 'estimates' || v === 'calendar' ? notices.data?.filter((n) => !n.readAt && n.view === v).length ?? 0 : 0);
  const next = STEPS.find((x) => !done.has(x.id));
  const failed = session.error ?? bikes.error;

  return (
    <AppContext value={app}>
      <div className="mini" data-guide={guide || undefined}>
        {guide && <section className="guide" aria-label="Przewodnik po demo">
          <ol aria-label={`Ukończone kroki: ${done.size} z ${STEPS.length}`}>{STEPS.map((x) => <li key={x.id} data-state={done.has(x.id) ? 'done' : x === next ? 'now' : undefined} />)}</ol>
          <p aria-live="polite">{next ? next.text : 'To już cała ścieżka. Klikaj dalej albo zacznij od nowa.'}</p>
          {next && (next.role !== role || next.view !== view) && <button type="button" className="button button-primary" onClick={() => { if (next.role !== role) enter(next.role); go(next.view, { bicycleId: SHOWN[0] }); }}>Pokaż</button>}
          {!next && <button type="button" className="button" onClick={onReset}>Od nowa</button>}
          <button type="button" className="icon-button" aria-label="Ukryj przewodnik" onClick={() => setGuide(false)}><Icon name="close" size={16} /></button>
        </section>}
        <div className="app">
          <header className="topbar">
            <h1><Logo /></h1>
            {current && listed.length > 1 && <label className="bike-picker"><span className="sr-only">Rower</span><select value={current.bicycle.id} onChange={(e) => { setPart(undefined); setPicked(e.target.value); }}>{listed.map(({ bicycle: b, customerName }) => <option key={b.id} value={b.id}>{b.brand} {b.model}{role === 'technician' ? `, ${customerName}` : ''}</option>)}</select></label>}
            <p className="demo-badge">Dane demonstracyjne</p>
            <div className="topbar-end">
              <div className="segmented role" role="group" aria-label="Panel">{ROLES.map(([r, label]) => <button key={r} type="button" aria-pressed={role === r} onClick={() => { if (role !== r) enter(r); }}>{label}</button>)}</div>
              {app && <Bell key={role} list={notices.data ?? []} />}
            </div>
          </header>
          <nav className="views" aria-label="Widoki">{NAV.map(([v, label, icon]) => <button key={v} type="button" aria-current={v === view ? 'page' : undefined} onClick={() => go(v)}><Icon name={icon} /><span>{label}</span>{waiting(v) > 0 && <span className="badge"><span className="sr-only">Nowe: </span>{waiting(v)}</span>}</button>)}</nav>
          <main>
            {failed && <div className="explorer-message"><ErrorNote error={failed} onRetry={refresh} /></div>}
            {app && !Page && <BicycleExplorer key={`${role}/${app.overview.bicycle.id}/${part ?? ''}`} repository={repository} session={app.session} bicycleId={app.overview.bicycle.id} saveFile={downloadFile} demo initialComponentId={part} onChange={refresh} />}
            {app && Page && <Page key={view === 'calendar' ? role : `${role}/${view}/${app.overview.bicycle.id}`} />}
            <div className="toast-region" role="status" aria-live="polite">{toast && <div key={toast.n} className="toast glass" data-tone={toast.tone}>{toast.text}<button type="button" className="icon-button" aria-label="Zamknij komunikat" onClick={() => setToast(null)}><Icon name="close" size={16} /></button></div>}</div>
          </main>
        </div>
      </div>
    </AppContext>
  );
}
