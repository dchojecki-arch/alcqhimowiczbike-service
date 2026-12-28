import { useEffect, useMemo, useState } from 'react';
import { createDemoService, DEMO_USERS } from '../data/demo';
import { createHttpRepository, createLocalRepository } from '../data/repositories';
import type { BikeRepository } from '../data/repository';
import { useQuery } from '../data/query';
import type { BikeService } from '../backend/bikeService';
import { BicycleExplorer, downloadFile } from '../ui/BicycleExplorer';
import type { SaveFile } from '../ui/context';
import { ErrorNote } from '../ui/primitives';
import { DEMO_PHOTOS } from './demoPhotos';

type Role = keyof typeof DEMO_USERS;
interface ArtifactRuntime { use(name: 'downloads'): Promise<{ save(file: { filename: string; data: Blob }): Promise<unknown> }> }

/** Podgląd w claude.ai blokuje zwykłe pobieranie, więc korzysta z własnej funkcji zapisu. */
const saveFile: SaveFile = async (filename, blob) => {
  const host = (globalThis as { claude?: ArtifactRuntime }).claude;
  if (host?.use) { try { await (await host.use('downloads')).save({ filename, data: blob }); return; } catch { /* brak zgody hosta, zostaje zwykłe pobieranie */ } }
  await downloadFile(filename, blob);
};

const HTTP = import.meta.env.VITE_DATA_MODE === 'http';

export function App() { return HTTP ? <HttpApp /> : <DemoApp />; }

/** Wersja demonstracyjna: prawdziwe reguły serwisu działają w pamięci przeglądarki. Odświeżenie strony przywraca dane. */
function DemoApp() {
  const [service, setService] = useState<BikeService | null>(null);
  const [role, setRole] = useState<Role>(new URLSearchParams(location.search).get('rola') === 'serwisant' ? 'technician' : 'client');
  useEffect(() => { void createDemoService('./', DEMO_PHOTOS).then(setService); }, []);
  const repository = useMemo(() => service && createLocalRepository(service, DEMO_USERS[role]), [service, role]);
  if (!repository) return null;
  return (
    <Shell key={role} repository={repository} demo>
      <div className="segmented role" role="group" aria-label="Panel">{([['client', 'Klient'], ['technician', 'Serwisant']] as const).map(([r, label]) => <button key={r} type="button" aria-pressed={role === r} onClick={() => setRole(r)}>{label}</button>)}</div>
    </Shell>
  );
}

const httpRepository = createHttpRepository(import.meta.env.VITE_API_URL || '/api');
function HttpApp() {
  const [login, setLogin] = useState(0);
  const session = useQuery(`login/${login}`, () => httpRepository.getSession());
  async function enter(userId: string) { await fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId }) }); setLogin((n) => n + 1); }
  // Wybór konta istnieje tylko w wersji deweloperskiej. Kompilacja produkcyjna usuwa ten kod.
  const accounts = import.meta.env.DEV && <div className="segmented role" role="group" aria-label="Konto testowe">{Object.values(DEMO_USERS).map((u) => <button key={u.id} type="button" aria-pressed={session.data?.user.id === u.id} onClick={() => void enter(u.id)}>{u.name}</button>)}</div>;
  return <Shell key={session.data?.user.id ?? login} repository={httpRepository} demo={false}>{accounts || undefined}</Shell>;
}

function Shell({ repository, demo, children }: { repository: BikeRepository; demo: boolean; children?: React.ReactNode }) {
  const session = useQuery('session', () => repository.getSession());
  const bikes = useQuery(session.data && 'bikes', () => repository.listBicycles());
  const [picked, setPicked] = useState<string | null>(() => new URLSearchParams(location.search).get('rower'));
  const current = bikes.data?.find((b) => b.bicycle.id === picked) ?? bikes.data?.[0];
  const failed = session.state === 'error' ? session : bikes.state === 'error' ? bikes : null;
  return (
    <div className="app">
      <header className="topbar">
        <h1>Bike Service OS</h1>
        {current && <label className="bike-picker"><span className="sr-only">Rower</span><select id="bike" value={current.bicycle.id} onChange={(e) => setPicked(e.target.value)}>{bikes.data!.map(({ bicycle: b, customerName }) => <option key={b.id} value={b.id}>{b.brand} {b.model}{session.data?.user.role === 'technician' ? `, ${customerName}` : ''}</option>)}</select></label>}
        {demo && <p className="demo-badge" title="Osoby, rowery i wpisy są zmyślone. Model 3D jest poglądowy i nie przedstawia żadnej marki.">Dane demonstracyjne</p>}
        <div className="topbar-end">{children ?? <span className="muted">{session.data?.user.name}</span>}</div>
      </header>
      <main>
        {failed?.error && <div className="explorer-message"><ErrorNote error={failed.error} onRetry={failed.retry} /></div>}
        {bikes.data?.length === 0 && <div className="explorer-message"><div className="note"><p className="note-title">Nie masz jeszcze rowerów</p><p>Serwis doda rower przy pierwszej wizycie.</p></div></div>}
        {session.data && current && <BicycleExplorer repository={repository} session={session.data} bicycleId={current.bicycle.id} saveFile={saveFile} demo={demo} />}
      </main>
    </div>
  );
}
