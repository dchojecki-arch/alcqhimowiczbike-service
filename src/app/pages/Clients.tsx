import { useState } from 'react';
import { useQuery } from '../../data/query';
import { BICYCLE_TYPE_LABELS, BICYCLE_TYPES, type BicycleType } from '../../domain/entities';
import { COMPONENT_REGISTRY, isAssembly, TYPICAL_PARTS } from '../../domain/registry';
import { CHANNEL_LABELS, CHANNELS, DELIVERY_LABELS, type Access, type Channels, type CustomerRow } from '../../domain/shop';
import { formatDate } from '../../ui/format';
import { Icon } from '../../ui/Icon';
import { EmptyNote, Field, Modal, QueryView } from '../../ui/primitives';
import { useApp, useSave } from '../context';

const orNull = (s: string) => s.trim() || null;

export function ClientsPage() {
  const { repository, overview, version, open } = useApp();
  const customers = useQuery('customers', () => repository.listCustomers(), version);
  const [access, setAccess] = useState<Access | null>(null);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  return (
    <div className="page"><div className="page-inner">
      <header className="page-head"><div><h2>Klienci i rowery</h2></div>{!adding && <button type="button" className="button button-primary" onClick={() => setAdding(true)}><Icon name="plus" />Dodaj rower</button>}</header>
      {adding && <BikeForm onClose={() => setAdding(false)} onAccess={(a) => { setAdding(false); setAccess(a); }} />}
      <div className="page-columns">
        <Selected key={overview.bicycle.id} onAccess={setAccess} />
        <section className="card glass"><h3>Wszyscy klienci</h3>
          <Field label="Szukaj po nazwisku lub numerze roweru">{(p) => <input {...p} type="search" value={query} onChange={(e) => setQuery(e.target.value)} />}</Field>
          <QueryView query={customers}>{(rows) => { const list = rows.filter((c) => !q || `${c.name} ${c.bikes.map((b) => `${b.number} ${b.label}`).join(' ')}`.toLowerCase().includes(q)); return list.length ? <ul className="customers">{list.map((c) => <li key={c.id}><p className="item-name">{c.name}</p>{c.bikes.map((b) => <button key={b.id} type="button" aria-current={b.id === overview.bicycle.id || undefined} onClick={() => open('clients', { bicycleId: b.id })}><span>{b.label}</span><code>{b.number}</code></button>)}</li>)}</ul> : <EmptyNote title="Nie znaleziono klienta" />; }}</QueryView>
        </section>
      </div>
      {access && <AccessCard access={access} onClose={() => setAccess(null)} />}
    </div></div>
  );
}

function Selected({ onAccess }: { onAccess: (a: Access) => void }) {
  const { repository, overview } = useApp();
  const b = overview.bicycle;
  const { version } = useApp();
  const customers = useQuery('customers', () => repository.listCustomers(), version);
  const channels = useQuery('channels', () => repository.getChannels());
  const deliveries = useQuery(`deliveries/${b.id}`, () => repository.listDeliveries(b.id), version);
  const customer = customers.data?.find((c) => c.id === b.customerId);
  const reach = channels.data && CHANNELS.filter((k) => channels.data![k] && (k === 'SMS' ? customer?.phone : customer?.email)).map((k) => CHANNEL_LABELS[k]);
  const access = useSave(), message = useSave();
  const [confirm, setConfirm] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  return (
    <div className="page-list">
      <section className="card glass"><h3>{overview.customerName}</h3>
        <dl className="facts"><div><dt>Wybrany rower</dt><dd>{b.brand} {b.model}</dd></div><div><dt>Numer do logowania</dt><dd><code>{b.number}</code></dd></div></dl>
        {confirm ? <div className="note"><p>Obecne hasło przestanie działać, a klient zostanie wylogowany ze wszystkich urządzeń.</p><div className="row wrap"><button type="button" className="button button-primary" disabled={access.busy} onClick={() => void access.save(() => repository.issueAccess(b.id), 'Nowe hasło jest gotowe.').then((a) => { if (a) { setConfirm(false); onAccess(a); } })}>{access.busy ? 'Tworzenie' : 'Wygeneruj'}</button><button type="button" className="button" onClick={() => setConfirm(false)}>Anuluj</button></div></div>
          : <button type="button" className="button" onClick={() => setConfirm(true)}><Icon name="key" />Wygeneruj nowe hasło</button>}
        {access.errors.form && <p className="field-error" role="alert">{access.errors.form}</p>}
      </section>
      {customer && <Contact customer={customer} bicycleId={b.id} channels={channels.data} />}
      <form className="card glass form" noValidate onSubmit={(e) => { e.preventDefault(); void message.save(() => repository.sendMessage({ bicycleId: b.id, title, body }), 'Powiadomienie wysłane do klienta.').then((r) => { if (r) { setTitle(''); setBody(''); } }); }}>
        <h3>Powiadomienie do klienta</h3>
        <Field label="Tytuł" error={message.errors.title}>{(p) => <input {...p} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <Field label="Treść" error={message.errors.body} hint={reach?.length ? `Klient zobaczy je w aplikacji i dostanie: ${reach.join(', ')}.` : 'Klient zobaczy je w aplikacji pod ikoną dzwonka. SMS i e-mail nie wyjdą.'}>{(p) => <textarea {...p} rows={3} value={body} onChange={(e) => setBody(e.target.value)} />}</Field>
        <button type="submit" className="button button-primary" disabled={message.busy}>{message.busy ? 'Wysyłanie' : 'Wyślij powiadomienie'}</button>
        {Boolean(deliveries.data?.length) && <><h4>Wysłane poza aplikację</h4><ul className="recent">{deliveries.data!.slice(0, 5).map((d) => <li key={d.id}><time dateTime={d.createdAt}>{formatDate(d.createdAt)}</time><span>{CHANNEL_LABELS[d.channel]}: {d.title} <small>{DELIVERY_LABELS[d.status]}{d.error ? `. ${d.error}` : ''}</small></span></li>)}</ul></>}
      </form>
    </div>
  );
}

function Contact({ customer: c, bicycleId, channels }: { customer: CustomerRow; bicycleId: string; channels: Channels | null }) {
  const { repository } = useApp();
  const { busy, errors, save } = useSave();
  const [phone, setPhone] = useState(c.phone ?? '');
  const [email, setEmail] = useState(c.email ?? '');
  const off = channels && CHANNELS.filter((k) => !channels[k]).map((k) => CHANNEL_LABELS[k]);
  return (
    <form className="card glass form" noValidate onSubmit={(e) => { e.preventDefault(); void save(() => repository.saveContact({ bicycleId, phone: orNull(phone), email: orNull(email) }), 'Kontakt zapisany.'); }}>
      <h3>Kontakt do powiadomień</h3>
      <div className="grid-2">
        <Field label="Telefon" error={errors.phone}>{(p) => <input {...p} type="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} />}</Field>
        <Field label="E-mail" error={errors.email}>{(p) => <input {...p} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
      </div>
      {off && off.length > 0 && <p className="hint">Niepodłączone: {off.join(', ')}. Kontakt się zapisze, ale wiadomości wyjdą dopiero po podłączeniu dostawcy.</p>}
      <button type="submit" className="button" disabled={busy}>{busy ? 'Zapisywanie' : 'Zapisz kontakt'}</button>
    </form>
  );
}

function AccessCard({ access: a, onClose }: { access: Access; onClose: () => void }) {
  const { notify } = useApp();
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

function BikeForm({ onClose, onAccess }: { onClose: () => void; onAccess: (a: Access) => void }) {
  const { repository, version, open } = useApp();
  const customers = useQuery('customers', () => repository.listCustomers(), version);
  const { busy, errors, save } = useSave();
  const [f, setF] = useState({ customerId: '', customerName: '', customerPhone: '', customerEmail: '', brand: '', model: '', type: 'mountain-bike' as BicycleType, year: '', serialNumber: '', frameNumber: '', mileage: '0' });
  const [parts, setParts] = useState<ReadonlySet<string>>(new Set(TYPICAL_PARTS['mountain-bike']));
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const num = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : -1);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const a = await save(() => repository.createBicycle({ customerId: f.customerId || null, customerName: f.customerName, customerPhone: f.customerId ? null : orNull(f.customerPhone), customerEmail: f.customerId ? null : orNull(f.customerEmail), brand: f.brand, model: f.model, type: f.type, year: f.year.trim() ? num(f.year) : null, serialNumber: orNull(f.serialNumber), frameNumber: orNull(f.frameNumber), mileage: num(f.mileage), optionalParts: [...parts] }), 'Rower dodany.');
    if (a) { onAccess(a); open('clients', { bicycleId: a.bicycleId }); }
  }
  const field = (key: 'brand' | 'model' | 'serialNumber' | 'frameNumber' | 'year' | 'mileage', label: string, numeric = false) => <Field label={label} error={errors[key] && (key === 'mileage' ? 'Podaj pełne kilometry' : errors[key])}>{(p) => <input {...p} inputMode={numeric ? 'numeric' : undefined} value={f[key]} onChange={(e) => set({ [key]: e.target.value })} />}</Field>;
  return (
    <form className="card glass form" noValidate aria-label="Nowy rower" onSubmit={(e) => void submit(e)}>
      <h3>Nowy rower</h3>
      <div className="grid-2">
        <Field label="Klient" error={errors.customerId}>{(p) => <select {...p} value={f.customerId} onChange={(e) => set({ customerId: e.target.value })}><option value="">Nowy klient</option>{customers.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
        {!f.customerId && <Field label="Imię i nazwisko" error={errors.customerName}>{(p) => <input {...p} autoComplete="off" value={f.customerName} onChange={(e) => set({ customerName: e.target.value })} />}</Field>}
        {!f.customerId && <Field label="Telefon (niewymagany)" error={errors.customerPhone}>{(p) => <input {...p} type="tel" autoComplete="off" value={f.customerPhone} onChange={(e) => set({ customerPhone: e.target.value })} />}</Field>}
        {!f.customerId && <Field label="E-mail (niewymagany)" error={errors.customerEmail}>{(p) => <input {...p} type="email" autoComplete="off" value={f.customerEmail} onChange={(e) => set({ customerEmail: e.target.value })} />}</Field>}
        <Field label="Rodzaj roweru">{(p) => <select {...p} value={f.type} onChange={(e) => { const type = e.target.value as BicycleType; set({ type }); setParts(new Set(TYPICAL_PARTS[type])); }}>{BICYCLE_TYPES.map((t) => <option key={t} value={t}>{BICYCLE_TYPE_LABELS[t]}</option>)}</select>}</Field>
        {field('brand', 'Marka')}{field('model', 'Model')}{field('year', 'Rok', true)}{field('serialNumber', 'Numer seryjny')}{field('frameNumber', 'Numer ramy')}{field('mileage', 'Przebieg (km)', true)}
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
