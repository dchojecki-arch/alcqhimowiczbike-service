import { useEffect, useRef, useState } from 'react';
import { useQuery, type QueryResult } from '../../data/query';
import { getRegistryEntry } from '../../domain/registry';
import type { Access } from '../../domain/shop';
import { addDays, CARD_LABELS, TASK_SOURCES, type AppointmentView, type CardStatus, type CardTask, type Intake, type ServiceCardView, type TaskHint } from '../../domain/workshop';
import { formatDate, formatKm, localToday } from '../../ui/format';
import { Icon } from '../../ui/Icon';
import { EmptyNote, Field, QueryView } from '../../ui/primitives';
import { useApp, useSave } from '../context';
import { AccessCard, BikeForm } from './Clients';

export const Phone = ({ value }: { value: string | null }) => (value ? <a className="tel" href={`tel:${value}`}>{value}</a> : <span className="muted">Nie podano</span>);

/** Wybór roweru z wyszukiwaniem po kliencie, rowerze i numerze. */
export function BikeSelect({ value, onChange, error }: { value: string; onChange: (id: string) => void; error?: string }) {
  const { repository, version } = useApp();
  const bikes = useQuery('all-bikes', () => repository.listBicycles(), version);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const all = [...bikes.data ?? []].sort((a, b) => a.customerName.localeCompare(b.customerName, 'pl'));
  const list = all.filter(({ bicycle: b, customerName }) => b.id === value || !q || `${customerName} ${b.brand} ${b.model} ${b.number}`.toLowerCase().includes(q));
  return (
    <div className="grid-2">
      <Field label="Szukaj klienta lub roweru">{(p) => <input {...p} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />}</Field>
      <Field label="Rower" error={error}>{(p) => <select {...p} value={value} onChange={(e) => onChange(e.target.value)}><option value="">{list.length ? 'Wybierz rower' : 'Nic nie znaleziono'}</option>{list.map(({ bicycle: b, customerName }) => <option key={b.id} value={b.id}>{customerName}: {b.brand} {b.model}</option>)}</select>}</Field>
    </div>
  );
}

/* ---- Lista zadań w formularzu ---- */

interface Row { key: number; id: string | null; text: string; componentId: string | null; source?: string }
let rowKey = 0;
const fromTask = (t: CardTask): Row => ({ key: ++rowKey, id: t.id, text: t.text, componentId: t.componentId });
const fromHint = (h: TaskHint): Row => ({ key: ++rowKey, id: null, text: h.text, componentId: h.componentId, source: TASK_SOURCES[h.source] });
const toInput = (rows: Row[]) => rows.map(({ id, text, componentId }) => ({ id, text, componentId }));

function TaskEditor({ rows, onChange, errors }: { rows: Row[]; onChange: (r: Row[]) => void; errors: Record<string, string> }) {
  const [text, setText] = useState('');
  const add = () => { if (text.trim()) { onChange([...rows, { key: ++rowKey, id: null, text: text.trim(), componentId: null }]); setText(''); } };
  return (
    <fieldset className="task-editor"><legend>Lista rzeczy do zrobienia</legend>
      {rows.length > 0 && <ol>{rows.map((r, n) => <li key={r.key}><Field label={r.source ? `Zadanie ${n + 1}. ${r.source}` : `Zadanie ${n + 1}`} error={errors[`tasks.${n}.text`]}>{(p) => <textarea {...p} rows={1} value={r.text} onChange={(e) => onChange(rows.map((x) => (x.key === r.key ? { ...x, text: e.target.value } : x)))} />}</Field><button type="button" className="icon-button" aria-label={`Usuń zadanie ${n + 1}`} onClick={() => onChange(rows.filter((x) => x.key !== r.key))}><Icon name="close" size={16} /></button></li>)}</ol>}
      <Field label="Nowe zadanie" error={errors.tasks}>{(p) => <div className="row"><input {...p} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /><button type="button" className="button" disabled={!text.trim()} onClick={add}><Icon name="plus" />Dodaj</button></div>}</Field>
    </fieldset>
  );
}

interface Facts { promisedOn: string; request: string; accessories: string; note: string }
function FactFields({ value: f, onChange, errors, minDate }: { value: Facts; onChange: (p: Partial<Facts>) => void; errors: Record<string, string>; minDate?: string }) {
  return (<>
    <Field label="Co zgłasza klient" error={errors.request}>{(p) => <textarea {...p} rows={2} value={f.request} onChange={(e) => onChange({ request: e.target.value })} />}</Field>
    <Field label="Krótka notatka dla serwisanta" error={errors.note} hint="Klient jej nie zobaczy.">{(p) => <textarea {...p} rows={2} value={f.note} onChange={(e) => onChange({ note: e.target.value })} />}</Field>
    <div className="grid-2">
      <Field label="Co zostawił z rowerem" error={errors.accessories}>{(p) => <input {...p} placeholder="Na przykład ładowarka, zapięcie" value={f.accessories} onChange={(e) => onChange({ accessories: e.target.value })} />}</Field>
      <Field label="Planowany odbiór" error={errors.promisedOn}>{(p) => <input {...p} type="date" min={minDate} value={f.promisedOn} onChange={(e) => onChange({ promisedOn: e.target.value })} />}</Field>
    </div>
  </>);
}

/* ---- Przyjęcie roweru ---- */

export function ReceiveForm({ bicycleId: first, visit, onClose }: { bicycleId: string; visit: AppointmentView | null; onClose: (done: boolean) => void }) {
  const { repository } = useApp();
  const [bicycleId, setBike] = useState(first);
  const [adding, setAdding] = useState(false);
  const [access, setAccess] = useState<Access | null>(null);
  const intake = useQuery(bicycleId && `intake/${bicycleId}`, () => repository.getIntake(bicycleId));
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest' }); ref.current?.querySelector('h3')?.focus(); }, []);
  return (
    <section ref={ref} className="card glass" aria-label="Przyjęcie roweru"><h3 tabIndex={-1}>Przyjęcie roweru na serwis</h3>
      {visit && <p>{visit.bikeLabel}, {visit.customerName}</p>}
      {visit?.guest && !bicycleId && <p className="hint">Karta serwisowa musi mieć rower w bazie. Wybierz go z listy albo dodaj klienta. Samą wizytę możesz zostawić w kalendarzu bez zakładania konta.</p>}
      {(!visit || visit.guest) && !adding && <BikeSelect value={bicycleId} onChange={setBike} />}
      {visit?.guest && !bicycleId && !adding && <button type="button" className="button button-primary" onClick={() => setAdding(true)}><Icon name="plus" />Dodaj klienta i rower</button>}
      {adding && <BikeForm customerId="" name={visit?.guest?.name} phone={visit?.guest?.phone ?? ''} onClose={() => setAdding(false)} onAccess={(a) => { setAdding(false); setBike(a.bicycleId); setAccess(a); }} />}
      {access && <AccessCard access={access} onClose={() => setAccess(null)} />}
      {bicycleId ? <QueryView query={intake}>{(d) => d.activeCard ? <EmptyNote title="Ten rower jest już w serwisie">Ma otwartą kartę {d.activeCard}. Znajdziesz ją w zakładce „W serwisie”.</EmptyNote> : <ReceiveFields key={bicycleId} bicycleId={bicycleId} visit={visit} intake={d} onClose={onClose} />}</QueryView> : null}
      {!adding && (!bicycleId || intake.data?.activeCard) && <button type="button" className="button" onClick={() => onClose(false)}>Zamknij</button>}
    </section>
  );
}

function ReceiveFields({ bicycleId, visit, intake, onClose }: { bicycleId: string; visit: AppointmentView | null; intake: Intake; onClose: (done: boolean) => void }) {
  const { repository } = useApp();
  const { busy, errors, save } = useSave();
  const [facts, setFacts] = useState<Facts>({ promisedOn: '', request: visit ? [visit.service, visit.note].filter(Boolean).join('. ') : '', accessories: '', note: visit?.staffNote ?? '' });
  const [mileage, setMileage] = useState(String(intake.mileage));
  const [rows, setRows] = useState<Row[]>(() => {
    // Kroki wizyty idą na kartę z tym samym identyfikatorem. Pozycji z ich kosztorysu nie powtarzamy.
    const steps = visit?.steps ?? [], own = visit?.estimate ? ` (${visit.estimate.number})` : null;
    return [...steps.map((s): Row => ({ key: ++rowKey, id: s.id, text: s.text, componentId: null })), ...intake.hints.filter((h) => !(h.source === 'ESTIMATE' && own && steps.some((s) => h.text === `${s.text}${own}`))).map(fromHint)];
  });
  const km = /^\d+$/.test(mileage.trim()) ? Number(mileage) : -1;
  return (
    <form className="form" noValidate aria-label="Karta serwisowa" onSubmit={(e) => { e.preventDefault(); void save(() => repository.receiveBicycle({ bicycleId, appointmentId: visit?.id ?? null, mileage: km, ...facts, promisedOn: facts.promisedOn || null, tasks: toInput(rows) }), 'Rower przyjęty. Karta serwisowa jest gotowa.').then((r) => { if (r) onClose(true); }); }}>
      <Field label="Przebieg (km)" error={errors.mileage && (km < 0 ? 'Podaj pełne kilometry' : errors.mileage)}>{(p) => <input {...p} inputMode="numeric" value={mileage} onChange={(e) => setMileage(e.target.value)} />}</Field>
      <FactFields value={facts} onChange={(p) => setFacts((x) => ({ ...x, ...p }))} errors={errors} minDate={localToday()} />
      {intake.hints.length > 0 && <p className="hint">Listę podpowiadamy ze zgłoszeń klienta, kosztorysów, przeglądów i historii części. Usuń to, czego nie robisz.</p>}
      <TaskEditor rows={rows} onChange={setRows} errors={errors} />
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : 'Przyjmij i utwórz kartę'}</button><button type="button" className="button" onClick={() => onClose(false)}>Anuluj</button></div>
    </form>
  );
}

/* ---- Rowery w serwisie ---- */

const ORDER: CardStatus[] = ['RECEIVED', 'IN_PROGRESS', 'WAITING', 'READY'];
export function Workshop({ cards }: { cards: QueryResult<ServiceCardView[]> }) {
  return (
    <QueryView query={cards} lines={8}>{(rows) => { const released = rows.filter((c) => c.status === 'RELEASED').sort((a, b) => b.releasedAt!.localeCompare(a.releasedAt!)); return (<>
      {rows.length === released.length && <EmptyNote title="W serwisie nie ma teraz rowerów">Po przyjęciu roweru pojawi się tu jego karta z listą zadań.</EmptyNote>}
      <div className="cards">{ORDER.flatMap((s) => rows.filter((c) => c.status === s)).map((c) => <Card key={c.id} card={c} />)}</div>
      {released.length > 0 && <details className="legend-box"><summary>Wydane w ostatnich 30 dniach</summary><div className="cards">{released.map((c) => <Card key={c.id} card={c} />)}</div></details>}
    </>); }}</QueryView>
  );
}

function Card({ card: c }: { card: ServiceCardView }) {
  const { repository, open } = useApp();
  const { busy, errors, save } = useSave();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<'READY' | 'RELEASED' | null>(null);
  const today = localToday(), closed = c.status === 'RELEASED';
  const left = c.tasks.filter((t) => !t.doneAt).length, late = !closed && c.status !== 'READY' && c.promisedOn !== null && c.promisedOn < today;
  const MESSAGES: Record<CardStatus, string> = { RECEIVED: '', IN_PROGRESS: 'Naprawa w toku.', WAITING: 'Naprawa wstrzymana.', READY: 'Rower gotowy. Klient dostał powiadomienie.', RELEASED: 'Rower wydany.' };
  const move = (status: CardStatus) => void save(() => repository.setCardStatus({ id: c.id, status }), MESSAGES[status]).then((r) => { if (r) setConfirm(null); });
  // Niezrobione zadania albo pominięty etap „gotowy” wymagają potwierdzenia.
  const finish = (status: 'READY' | 'RELEASED') => (left > 0 || (status === 'RELEASED' && c.status !== 'READY') ? setConfirm(status) : move(status));
  if (editing) return <article className="card glass" aria-label={`Karta ${c.number}`}><CardEditor card={c} onClose={() => setEditing(false)} /></article>;
  return (
    <article className="card glass service-card" aria-label={`Karta ${c.number}`}>
      <header className="card-head"><div><h3>{c.bikeLabel}</h3><p className="muted">{c.customerName}{c.customerPhone && <>, <Phone value={c.customerPhone} /></>}</p></div><span className="tag" data-tone={c.status === 'READY' ? 'good' : c.status === 'WAITING' ? 'wait' : 'muted'}>{CARD_LABELS[c.status]}</span></header>
      <dl className="facts"><div><dt>Karta</dt><dd>{c.number}, przyjęty {formatDate(c.receivedOn)}</dd></div><div><dt>Odbiór</dt><dd className={late ? 'overdue' : undefined}>{c.promisedOn ? formatDate(c.promisedOn) : 'Nie ustalono'}{late && ', po terminie'}{!late && !closed && c.promisedOn === today && ', dziś'}{!closed && c.promisedOn === addDays(today, 1) && ', jutro'}</dd></div><div><dt>Przebieg</dt><dd>{formatKm(c.mileage)}</dd></div>{c.accessories && <div><dt>Zostawił</dt><dd>{c.accessories}</dd></div>}</dl>
      {c.request && <section><h4>Klient zgłasza</h4><p className="prewrap">{c.request}</p></section>}
      {c.note && <section><h4>Notatka</h4><p className="prewrap">{c.note}</p></section>}
      <section><h4>Do zrobienia{c.tasks.length > 0 && <span className="count"> {c.tasks.length - left} z {c.tasks.length}</span>}</h4>
        {c.tasks.length ? <ul className="tasks">{c.tasks.map((t) => <li key={t.id}><label className="check"><input type="checkbox" checked={Boolean(t.doneAt)} disabled={busy || closed} onChange={(e) => void save(() => repository.setCardTask({ cardId: c.id, taskId: t.id, done: e.target.checked }), e.target.checked ? 'Zadanie wykonane.' : 'Zadanie wróciło na listę.')} /><span><span>{t.text}</span>{t.doneBy && <small>{t.doneBy}</small>}</span></label>{t.componentId && !closed && getRegistryEntry(t.componentId) && <button type="button" className="icon-button" aria-label={`Otwórz część: ${getRegistryEntry(t.componentId)!.displayName}`} title="Otwórz część i dodaj wpis" onClick={() => open('bike', { bicycleId: c.bicycleId, componentId: t.componentId! })}><Icon name="part" size={18} /></button>}</li>)}</ul> : <p className="muted">Lista jest pusta. Dodaj zadania przez „Edytuj kartę”.</p>}
      </section>
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      {confirm ? <div className="note"><p>{[left > 0 && `Niezrobione zadania: ${left}.`, confirm === 'READY' ? 'Klient dostanie wiadomość, że może odebrać rower.' : 'Karta zostanie zamknięta i nie da się jej już zmienić.'].filter(Boolean).join(' ')}</p><div className="row wrap"><button type="button" className="button button-primary" disabled={busy} onClick={() => move(confirm)}>{confirm === 'READY' ? 'Oznacz jako gotowy' : 'Wydaj mimo to'}</button><button type="button" className="button" onClick={() => setConfirm(null)}>Wróć</button></div></div>
        : !closed && <footer className="row wrap">
          {c.status !== 'READY' && <button type="button" className="button button-primary" disabled={busy} onClick={() => finish('READY')}><Icon name="check" />Gotowy do odbioru</button>}
          {c.status === 'READY' && <button type="button" className="button button-primary" disabled={busy} onClick={() => finish('RELEASED')}><Icon name="check" />Wydaj rower</button>}
          {c.status !== 'IN_PROGRESS' && <button type="button" className="button" disabled={busy} onClick={() => move('IN_PROGRESS')}>{c.status === 'RECEIVED' ? 'Rozpocznij' : 'Wznów naprawę'}</button>}
          {(c.status === 'RECEIVED' || c.status === 'IN_PROGRESS') && <button type="button" className="button" disabled={busy} onClick={() => move('WAITING')}>Wstrzymaj</button>}
          {c.status !== 'READY' && <button type="button" className="button" disabled={busy} onClick={() => finish('RELEASED')}>Wydaj bez naprawy</button>}
          <button type="button" className="button" onClick={() => setEditing(true)}><Icon name="edit" />Edytuj kartę</button>
          <button type="button" className="button" onClick={() => open('estimates', { bicycleId: c.bicycleId })}><Icon name="bill" />Kosztorysy</button>
        </footer>}
    </article>
  );
}

function CardEditor({ card: c, onClose }: { card: ServiceCardView; onClose: () => void }) {
  const { repository } = useApp();
  const { busy, errors, save } = useSave();
  const [facts, setFacts] = useState<Facts>({ promisedOn: c.promisedOn ?? '', request: c.request, accessories: c.accessories, note: c.note });
  const [rows, setRows] = useState<Row[]>(() => c.tasks.map(fromTask));
  return (
    <form className="form" noValidate aria-label={`Edycja karty ${c.number}`} onSubmit={(e) => { e.preventDefault(); void save(() => repository.saveServiceCard({ id: c.id, ...facts, promisedOn: facts.promisedOn || null, tasks: toInput(rows) }), 'Karta zapisana.').then((r) => { if (r) onClose(); }); }}>
      <h3>{c.bikeLabel}, karta {c.number}</h3>
      <FactFields value={facts} onChange={(p) => setFacts((x) => ({ ...x, ...p }))} errors={errors} />
      <TaskEditor rows={rows} onChange={setRows} errors={errors} />
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : 'Zapisz kartę'}</button><button type="button" className="button" onClick={onClose}>Anuluj</button></div>
    </form>
  );
}
