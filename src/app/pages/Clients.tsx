import { useRef, useState } from 'react';
import { useQuery } from '../../data/query';
import { BICYCLE_TYPE_LABELS, BICYCLE_TYPES, type BicycleType } from '../../domain/entities';
import { COMPONENT_REGISTRY, isAssembly, TYPICAL_PARTS } from '../../domain/registry';
import { CHANNEL_LABELS, CHANNELS, DELIVERY_LABELS, type Access, type CustomerBike, type CustomerDetails } from '../../domain/shop';
import { CARD_LABELS } from '../../domain/workshop';
import { formatDate, formatKm, plural } from '../../ui/format';
import { Icon } from '../../ui/Icon';
import { EmptyNote, Field, Modal, QueryView } from '../../ui/primitives';
import { useApp, useSave, useShell } from '../context';
import { Phone } from './Cards';

const orNull = (s: string) => s.trim() || null;
const wholeNumber = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : -1);
/** Bez polskich znaków i odstępów, żeby „zielinski” i „600 100 200” też znajdowały klienta. */
const searchable = (s: string) => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\p{M}\s-]/gu, '');

export function ClientsPage() {
  const { repository, overview, version, open } = useShell();
  const customers = useQuery('customers', () => repository.listCustomers(), version);
  const [access, setAccess] = useState<Access | null>(null);
  /** Pusty tekst oznacza nowego klienta. */
  const [adding, setAdding] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const details = useRef<HTMLDivElement>(null);
  const customerId = overview?.bicycle.customerId, q = searchable(query);
  function choose(bicycleId: string) {
    setAdding(null);
    open('clients', { bicycleId });
    // Na telefonie szczegóły są pod listą, więc trzeba do nich przejść.
    requestAnimationFrame(() => { if (details.current && details.current.offsetTop > 200 && matchMedia('(max-width: 899px)').matches) details.current.scrollIntoView(); details.current?.focus({ preventScroll: true }); });
  }
  return (
    <div className="page"><div className="page-inner wide">
      <header className="page-head"><div><h2>Klienci i rowery</h2></div>{adding === null && <button type="button" className="button button-primary" onClick={() => setAdding('')}><Icon name="plus" />Nowy klient</button>}</header>
      {adding !== null && <BikeForm key={adding} customerId={adding} onClose={() => setAdding(null)} onAccess={(a) => { setAdding(null); setAccess(a); }} />}
      <div className="clients">
        <section className="card glass"><h3>Wszyscy klienci</h3>
          <Field label="Szukaj" hint="Nazwisko, telefon, e-mail, rower lub jego numer.">{(p) => <input {...p} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />}</Field>
          <QueryView query={customers}>{(rows) => { const list = rows.filter((c) => !q || searchable([c.name, c.phone, c.email, ...c.bikes.map((b) => `${b.number} ${b.label}`)].join(' ')).includes(q)); return list.length ? <ul className="customers">{list.map((c) => <li key={c.id}><button type="button" aria-current={c.id === customerId || undefined} disabled={!c.bikes.length} onClick={() => choose(overview && c.id === customerId ? overview.bicycle.id : c.bikes[0]!.id)}><span className="item-name">{c.name}</span><small>{plural(c.bikes.length, 'rower', 'rowery', 'rowerów')}</small></button></li>)}</ul> : <EmptyNote title={rows.length ? 'Nie znaleziono klienta' : 'Nie ma jeszcze klientów'}>{rows.length ? null : 'Dodaj pierwszego klienta razem z jego rowerem.'}</EmptyNote>; }}</QueryView>
        </section>
        {customerId && <div ref={details} tabIndex={-1} className="page-list client-details" role="region" aria-label="Wybrany klient"><Client key={customerId} customerId={customerId} onAccess={setAccess} onAddBike={() => { setAdding(customerId); document.querySelector('.page')?.scrollTo({ top: 0 }); }} /></div>}
      </div>
      {access && <AccessCard access={access} onClose={() => setAccess(null)} />}
    </div></div>
  );
}

function Client({ customerId, onAccess, onAddBike }: { customerId: string; onAccess: (a: Access) => void; onAddBike: () => void }) {
  const { repository, version } = useApp();
  const customer = useQuery(`customer/${customerId}`, () => repository.getCustomer(customerId), version);
  return <QueryView query={customer} lines={8}>{(c) => <>
    <Profile customer={c} onAccess={onAccess} />
    <section className="card glass"><div className="card-head"><h3>{plural(c.bikes.length, 'rower', 'rowery', 'rowerów')}</h3><button type="button" className="button" onClick={onAddBike}><Icon name="plus" />Dodaj rower</button></div>
      <ul className="bikes">{c.bikes.map((b) => <Bike key={b.id} bike={b} />)}</ul></section>
    <Message customer={c} />
  </>}</QueryView>;
}

function Profile({ customer: c, onAccess }: { customer: CustomerDetails; onAccess: (a: Access) => void }) {
  const { repository } = useApp();
  const access = useSave(), form = useSave();
  const [mode, setMode] = useState<'view' | 'edit' | 'password'>('view');
  const [f, setF] = useState({ name: c.name, phone: c.phone ?? '', email: c.email ?? '' });
  const edit = () => { setF({ name: c.name, phone: c.phone ?? '', email: c.email ?? '' }); form.setErrors({}); setMode('edit'); };
  const field = (k: keyof typeof f, label: string, type = 'text') => <Field label={label} error={form.errors[k]}>{(p) => <input {...p} type={type} autoComplete="off" value={f[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} />}</Field>;
  if (mode === 'edit') return (
    <form className="card glass form" noValidate aria-label="Dane klienta" onSubmit={(e) => { e.preventDefault(); void form.save(() => repository.saveCustomer({ id: c.id, name: f.name, phone: orNull(f.phone), email: orNull(f.email) }), 'Dane klienta zapisane.').then((r) => { if (r) setMode('view'); }); }}>
      <h3>Dane klienta</h3>{field('name', 'Imię i nazwisko')}<div className="grid-2">{field('phone', 'Telefon', 'tel')}{field('email', 'E-mail', 'email')}</div>
      <p className="hint">Na ten numer i adres wychodzą powiadomienia.</p>
      {form.errors.form && <p className="field-error" role="alert">{form.errors.form}</p>}
      <div className="row wrap"><button type="submit" className="button button-primary" disabled={form.busy}>{form.busy ? 'Zapisywanie' : 'Zapisz dane'}</button><button type="button" className="button" onClick={() => setMode('view')}>Anuluj</button></div>
    </form>
  );
  return (
    <section className="card glass"><h3>{c.name}</h3>
      <dl className="facts"><div><dt>Telefon</dt><dd><Phone value={c.phone} /></dd></div><div><dt>E-mail</dt><dd>{c.email ? <a className="tel" href={`mailto:${c.email}`}>{c.email}</a> : <span className="muted">Nie podano</span>}</dd></div></dl>
      {mode === 'password' ? <div className="note"><p>Obecne hasło przestanie działać, a klient zostanie wylogowany ze wszystkich urządzeń.</p><div className="row wrap"><button type="button" className="button button-primary" disabled={access.busy} onClick={() => void access.save(() => repository.issueAccess(c.bikes[0]!.id), 'Nowe hasło jest gotowe.').then((a) => { if (a) { setMode('view'); onAccess(a); } })}>{access.busy ? 'Tworzenie' : 'Wygeneruj'}</button><button type="button" className="button" onClick={() => setMode('view')}>Anuluj</button></div></div>
        : <div className="row wrap"><button type="button" className="button" onClick={edit}><Icon name="edit" />Edytuj dane</button><button type="button" className="button" onClick={() => setMode('password')}><Icon name="key" />Wygeneruj nowe hasło</button></div>}
      {access.errors.form && <p className="field-error" role="alert">{access.errors.form}</p>}
    </section>
  );
}

function Bike({ bike: b }: { bike: CustomerBike }) {
  const { overview, open } = useApp();
  const [editing, setEditing] = useState(false);
  const label = `${b.brand} ${b.model}`, go = { bicycleId: b.id };
  const alerts = [
    b.activeCard && `W serwisie: ${CARD_LABELS[b.activeCard.status].toLowerCase()}, karta ${b.activeCard.number}`, b.nextVisit && `Wizyta ${formatDate(b.nextVisit.day)}, ${b.nextVisit.hour}`,
    b.openIssues > 0 && plural(b.openIssues, 'zgłoszenie klienta', 'zgłoszenia klienta', 'zgłoszeń klienta'), b.partsToCheck > 0 && plural(b.partsToCheck, 'część wymaga uwagi', 'części wymagają uwagi', 'części wymaga uwagi'), b.openEstimates > 0 && plural(b.openEstimates, 'otwarty kosztorys', 'otwarte kosztorysy', 'otwartych kosztorysów'),
  ].filter((x): x is string => Boolean(x));
  return (
    <li aria-label={label} data-current={b.id === overview.bicycle.id || undefined}>
      {editing ? <BikeEditor bike={b} onClose={() => setEditing(false)} /> : <>
        <div className="card-head"><div><h4>{label}</h4><p className="muted">{[BICYCLE_TYPE_LABELS[b.type], b.year, formatKm(b.mileage)].filter(Boolean).join(', ')}</p></div><code>{b.number}</code></div>
        <ul className="alerts">{alerts.map((a) => <li key={a}>{a}</li>)}<li className="muted">{b.lastServiceOn ? `Ostatni serwis ${formatDate(b.lastServiceOn)}` : 'Bez historii serwisu'}</li></ul>
        <div className="row wrap">
          <button type="button" className="button" onClick={() => open('bike', go)}><Icon name="bike" />Rower i historia</button>
          <button type="button" className="button" onClick={() => open('estimates', go)}><Icon name="bill" />Kosztorysy</button>
          {b.activeCard && <button type="button" className="button" onClick={() => open('calendar', { ...go, intent: 'cards' })}><Icon name="wrench" />Karta serwisowa</button>}
          {!b.activeCard && <button type="button" className="button" onClick={() => open('calendar', { ...go, intent: 'receive' })}><Icon name="wrench" />Przyjmij na serwis</button>}
          {!b.activeCard && !b.nextVisit && <button type="button" className="button" onClick={() => open('calendar', { ...go, intent: 'book' })}><Icon name="calendar" />Umów termin</button>}
          <button type="button" className="button" onClick={() => setEditing(true)}><Icon name="edit" />Edytuj rower</button>
        </div>
      </>}
    </li>
  );
}

type BikeText = { brand: string; model: string; type: BicycleType; year: string; serialNumber: string; frameNumber: string; mileage: string };
function BikeFields({ value: f, onChange, errors, typeHint }: { value: BikeText; onChange: (p: Partial<BikeText>) => void; errors: Record<string, string>; /** Podany blokuje zmianę rodzaju i wyjaśnia dlaczego. */ typeHint?: string }) {
  const field = (key: Exclude<keyof BikeText, 'type'>, label: string, numeric = false) => <Field label={label} error={errors[key] && (key === 'mileage' && wholeNumber(f.mileage) < 0 ? 'Podaj pełne kilometry' : errors[key])}>{(p) => <input {...p} inputMode={numeric ? 'numeric' : undefined} value={f[key]} onChange={(e) => onChange({ [key]: e.target.value })} />}</Field>;
  return (<>
    <Field label="Rodzaj roweru" error={errors.type} hint={typeHint}>{(p) => <select {...p} disabled={Boolean(typeHint)} value={f.type} onChange={(e) => onChange({ type: e.target.value as BicycleType })}>{BICYCLE_TYPES.map((t) => <option key={t} value={t}>{BICYCLE_TYPE_LABELS[t]}</option>)}</select>}</Field>
    {field('brand', 'Marka')}{field('model', 'Model')}{field('year', 'Rok', true)}{field('serialNumber', 'Numer seryjny')}{field('frameNumber', 'Numer ramy')}{field('mileage', 'Przebieg (km)', true)}
  </>);
}
const bikeInput = (f: BikeText) => ({ brand: f.brand, model: f.model, type: f.type, year: f.year.trim() ? wholeNumber(f.year) : null, serialNumber: orNull(f.serialNumber), frameNumber: orNull(f.frameNumber), mileage: wholeNumber(f.mileage) });

function BikeEditor({ bike: b, onClose }: { bike: CustomerBike; onClose: () => void }) {
  const { repository } = useApp();
  const { busy, errors, save } = useSave();
  const [f, setF] = useState<BikeText>({ brand: b.brand, model: b.model, type: b.type, year: b.year === null ? '' : String(b.year), serialNumber: b.serialNumber ?? '', frameNumber: b.frameNumber ?? '', mileage: String(b.mileage) });
  return (
    <form className="form" noValidate aria-label="Dane roweru" onSubmit={(e) => { e.preventDefault(); void save(() => repository.updateBicycle({ id: b.id, ...bikeInput(f) }), 'Dane roweru zapisane.').then((r) => { if (r) onClose(); }); }}>
      <h4>Dane roweru {b.number}</h4>
      <div className="grid-2"><BikeFields value={f} onChange={(p) => setF((x) => ({ ...x, ...p }))} errors={errors} typeHint={b.typeEditable ? undefined : 'Rower ma już historię, a od rodzaju zależy lista części, więc nie można go zmienić.'} /></div>
      {b.typeEditable && f.type !== b.type && <p className="hint">Lista części dopasuje się do nowego rodzaju. Pojedyncze części dodasz potem w widoku roweru.</p>}
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : 'Zapisz rower'}</button><button type="button" className="button" onClick={onClose}>Anuluj</button></div>
    </form>
  );
}

function Message({ customer: c }: { customer: CustomerDetails }) {
  const { repository, overview, version } = useApp();
  const { busy, errors, save } = useSave();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const bicycleId = overview.bicycle.id;
  const channels = useQuery('channels', () => repository.getChannels());
  const deliveries = useQuery(`deliveries/${c.id}`, () => repository.listDeliveries(bicycleId), version);
  const reach = channels.data && CHANNELS.filter((k) => channels.data![k] && (k === 'SMS' ? c.phone : c.email)).map((k) => CHANNEL_LABELS[k]);
  return (
    <form className="card glass form" noValidate aria-label="Powiadomienie do klienta" onSubmit={(e) => { e.preventDefault(); void save(() => repository.sendMessage({ bicycleId, title, body }), 'Powiadomienie wysłane do klienta.').then((r) => { if (r) { setTitle(''); setBody(''); } }); }}>
      <h3>Powiadomienie do klienta</h3>
      <Field label="Tytuł" error={errors.title}>{(p) => <input {...p} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Field label="Treść" error={errors.body} hint={reach?.length ? `Klient zobaczy je w aplikacji i dostanie: ${reach.join(', ')}.` : 'Klient zobaczy je w aplikacji pod ikoną dzwonka. SMS i e-mail nie wyjdą.'}>{(p) => <textarea {...p} rows={3} value={body} onChange={(e) => setBody(e.target.value)} />}</Field>
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Wysyłanie' : 'Wyślij powiadomienie'}</button>
      {Boolean(deliveries.data?.length) && <><h4>Wysłane poza aplikację</h4><ul className="recent">{deliveries.data!.slice(0, 5).map((d) => <li key={d.id}><time dateTime={d.createdAt}>{formatDate(d.createdAt)}</time><span>{CHANNEL_LABELS[d.channel]}: {d.title} <small>{DELIVERY_LABELS[d.status]}{d.error ? `. ${d.error}` : ''}</small></span></li>)}</ul></>}
    </form>
  );
}

function AccessCard({ access: a, onClose }: { access: Access; onClose: () => void }) {
  const { notify } = useShell();
  const copy = async () => { try { await navigator.clipboard.writeText(`Numer roweru: ${a.number}${a.password ? `\nHasło: ${a.password}` : ''}`); notify('Skopiowano dane do logowania.'); } catch { notify('Nie udało się skopiować. Przepisz dane ręcznie.', 'error'); } };
  return (
    <Modal label="Dane do logowania" className="dialog" onClose={onClose}>
      <div className="dialog-body stack"><h2>Dane do logowania</h2><p>{a.customerName}</p>
        <dl className="access"><div><dt>Numer roweru</dt><dd>{a.number}</dd></div>{a.password && <div><dt>Hasło</dt><dd data-testid="password">{a.password}</dd></div>}</dl>
        <p className="hint">{a.password ? 'Przekaż te dane klientowi teraz. Hasła nie da się później odczytać, można tylko wygenerować nowe.' : 'Klient loguje się swoim dotychczasowym hasłem. Może użyć numeru dowolnego ze swoich rowerów.'}</p>
        <div className="row wrap"><button type="button" className="button button-primary" onClick={() => void copy()}>Kopiuj dane</button><button type="button" className="button" onClick={onClose}>Gotowe</button></div>
      </div>
    </Modal>
  );
}

function BikeForm({ customerId: first, onClose, onAccess }: { customerId: string; onClose: () => void; onAccess: (a: Access) => void }) {
  const { repository, version, open } = useShell();
  const customers = useQuery('customers', () => repository.listCustomers(), version);
  const { busy, errors, save } = useSave();
  const [customerId, setCustomerId] = useState(first);
  const [person, setPerson] = useState({ name: '', phone: '', email: '' });
  const [f, setF] = useState<BikeText>({ brand: '', model: '', type: 'mountain-bike', year: '', serialNumber: '', frameNumber: '', mileage: '0' });
  const [parts, setParts] = useState<ReadonlySet<string>>(new Set(TYPICAL_PARTS['mountain-bike']));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const a = await save(() => repository.createBicycle({ customerId: customerId || null, customerName: person.name, customerPhone: customerId ? null : orNull(person.phone), customerEmail: customerId ? null : orNull(person.email), ...bikeInput(f), optionalParts: [...parts] }), 'Rower dodany.');
    if (a) { onAccess(a); open('clients', { bicycleId: a.bicycleId }); }
  }
  const contact = (k: keyof typeof person, label: string, error: string | undefined, type = 'text') => <Field label={label} error={error}>{(p) => <input {...p} type={type} autoComplete="off" value={person[k]} onChange={(e) => setPerson((x) => ({ ...x, [k]: e.target.value }))} />}</Field>;
  return (
    <form className="card glass form" noValidate aria-label="Nowy rower" onSubmit={(e) => void submit(e)}>
      <h3>{customerId ? 'Nowy rower' : 'Nowy klient i jego rower'}</h3>
      <div className="grid-2">
        <Field label="Klient" error={errors.customerId}>{(p) => <select {...p} value={customerId} onChange={(e) => setCustomerId(e.target.value)}><option value="">Nowy klient</option>{customers.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
        {!customerId && <>{contact('name', 'Imię i nazwisko', errors.customerName)}{contact('phone', 'Telefon (niewymagany)', errors.customerPhone, 'tel')}{contact('email', 'E-mail (niewymagany)', errors.customerEmail, 'email')}</>}
        <BikeFields value={f} onChange={(p) => { setF((x) => ({ ...x, ...p })); if (p.type) setParts(new Set(TYPICAL_PARTS[p.type])); }} errors={errors} />
      </div>
      <details className="legend-box"><summary>Części, które ma ten rower</summary><p className="hint">Zaznaczyliśmy typowe części dla tego rodzaju roweru. Odznacz te, których nie ma. Brakującą dodasz też później.</p>
        <div className="part-checks">{COMPONENT_REGISTRY.filter((r) => r.optional && !isAssembly(r.componentId)).map((r) => <label key={r.componentId} className="check"><input type="checkbox" checked={parts.has(r.componentId)} onChange={(e) => setParts((s) => { const n = new Set(s); if (e.target.checked) n.add(r.componentId); else n.delete(r.componentId); return n; })} /><span>{r.displayName}</span></label>)}</div>
      </details>
      <p className="hint">Model 3D pokaże typowy rower tego rodzaju, a nie dokładnie ten egzemplarz.</p>
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : 'Dodaj rower i wydaj numer'}</button><button type="button" className="button" onClick={onClose}>Anuluj</button></div>
    </form>
  );
}
