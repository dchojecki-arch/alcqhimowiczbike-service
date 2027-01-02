import { useState } from 'react';
import { useQuery } from '../../data/query';
import { WEEKDAYS } from '../../domain/workshop';
import { CHANNEL_LABELS, CHANNELS, type ShopSettings, type StaffAccess } from '../../domain/shop';
import { formatDate, parseMoney } from '../../ui/format';
import { Icon } from '../../ui/Icon';
import { EmptyNote, Field, QueryView } from '../../ui/primitives';
import { useApp, useSave } from '../context';

export function ShopPage() {
  const { repository } = useApp();
  const settings = useQuery('settings', () => repository.getSettings());
  const channels = useQuery('channels', () => repository.getChannels());
  return (
    <div className="page"><div className="page-inner narrow">
      <header className="page-head"><div><h2>Ustawienia serwisu</h2><p className="muted">Dane firmy, marki i usługi widać na ekranie przed logowaniem.</p></div></header>
      <QueryView query={settings} lines={8}>{(s) => <SettingsForm initial={s} />}</QueryView>
      <StaffAccounts />
      {/* Bez podłączonego dostawcy SMS i e-mail nie ma tu czego ustawiać. */}
      {channels.data && CHANNELS.some((k) => channels.data![k]) && <section className="card glass"><h3>Kanały powiadomień</h3>
        <QueryView query={channels} lines={2}>{(c) => <dl className="facts"><div><dt>W aplikacji</dt><dd>Działa</dd></div>{CHANNELS.map((k) => <div key={k}><dt>{CHANNEL_LABELS[k]}</dt><dd>{c[k] ? 'Podłączony' : 'Niepodłączony. Wiadomości nie wychodzą.'}</dd></div>)}</dl>}</QueryView>
        <p className="hint">Dostawcę SMS i e-mail podłącza się na serwerze aplikacji. Do klienta wychodzą: kosztorys do decyzji, umówiony, zmieniony lub odwołany termin, przypomnienie dzień przed wizytą, rower gotowy do odbioru, przypomnienie o przeglądzie i wiadomość od serwisu.</p>
      </section>}
    </div></div>
  );
}

/** Każdy serwisant ma własne konto, więc historia pokazuje, kto co zrobił. */
function StaffAccounts() {
  const { repository, version, notify } = useApp();
  const staff = useQuery('staff', () => repository.listStaff(), version);
  const { busy, errors, save } = useSave();
  const [f, setF] = useState({ name: '', login: '' });
  const [access, setAccess] = useState<StaffAccess | null>(null);
  const [reset, setReset] = useState<string | null>(null);
  const copy = async (a: StaffAccess) => { try { await navigator.clipboard.writeText(`Login: ${a.login}\nHasło: ${a.password}`); notify('Skopiowano dane do logowania.'); } catch { notify('Nie udało się skopiować. Przepisz dane ręcznie.', 'error'); } };
  const send = async (id: string | null, name: string, login: string) => { const a = await save(() => repository.saveStaff({ id, name, login }), id ? 'Nowe hasło jest gotowe.' : 'Konto serwisanta założone.'); if (a) { setAccess(a); setReset(null); if (!id) setF({ name: '', login: '' }); } };
  return (
    <section className="card glass form" aria-labelledby="staff-title"><h3 id="staff-title">Konta serwisantów</h3>
      <QueryView query={staff} lines={2}>{(rows) => rows.length ? <ul className="recent staff">{rows.map((s) => <li key={s.id}><span>{s.name} <small>{s.login}</small></span>
        {reset === s.id ? <span className="row wrap"><button type="button" className="button button-primary" disabled={busy} onClick={() => void send(s.id, s.name, s.login)}>Ustaw nowe hasło</button><button type="button" className="button" onClick={() => setReset(null)}>Anuluj</button></span> : <button type="button" className="button" aria-label={`Nowe hasło, ${s.name}`} onClick={() => setReset(s.id)}><Icon name="key" />Nowe hasło</button>}</li>)}</ul> : <EmptyNote title="Nie ma jeszcze kont z hasłem" />}</QueryView>
      {access && <div className="note" role="status"><p className="note-title">Dane do logowania: {access.name}</p><dl className="access"><div><dt>Login</dt><dd>{access.login}</dd></div><div><dt>Hasło</dt><dd data-testid="staff-password">{access.password}</dd></div></dl><p className="hint">Zapisz hasło teraz. Nie da się go później odczytać, można tylko ustawić nowe.</p><div className="row wrap"><button type="button" className="button button-primary" onClick={() => void copy(access)}>Kopiuj dane</button><button type="button" className="button" onClick={() => setAccess(null)}>Gotowe</button></div></div>}
      <form className="form" noValidate aria-label="Nowe konto serwisanta" onSubmit={(e) => { e.preventDefault(); void send(null, f.name, f.login); }}>
        <div className="grid-2">
          <Field label="Imię i nazwisko serwisanta" error={errors.name}>{(p) => <input {...p} autoComplete="off" value={f.name} onChange={(e) => setF((x) => ({ ...x, name: e.target.value }))} />}</Field>
          <Field label="Login" error={errors.login} hint="Na przykład marek.">{(p) => <input {...p} autoComplete="off" autoCapitalize="none" spellCheck={false} value={f.login} onChange={(e) => setF((x) => ({ ...x, login: e.target.value }))} />}</Field>
        </div>
        {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
        <button type="submit" className="button" disabled={busy}><Icon name="plus" />Dodaj konto serwisanta</button>
      </form>
    </section>
  );
}

let key = 0;
const amount = (v: number | null) => (v === null ? '' : (v / 100).toFixed(2).replace(/\.00$/, '').replace('.', ','));
/** Błędny tekst staje się -1, więc odrzuca go wspólna walidacja. */
const grosze = (t: string) => { const v = parseMoney(t); return v === undefined ? -1 : v; };
/** Jedna kwota albo widełki, na przykład 30-50. */
const priceText = (s: { price: number | null; priceTo: number | null }) => amount(s.price ?? null) + (s.priceTo ? `-${amount(s.priceTo)}` : '');
const priceOf = (t: string) => { const [from = '', to] = t.split(/[-–]/); return { price: grosze(from), priceTo: to === undefined ? null : grosze(to) ?? -1 }; };
function SettingsForm({ initial }: { initial: ShopSettings }) {
  const { repository } = useApp();
  const { busy, errors, save } = useSave();
  const [info, setInfo] = useState(initial.info);
  const [brands, setBrands] = useState(initial.info.brands.join('\n'));
  const [systems, setSystems] = useState(initial.info.ebikeSystems.join('\n'));
  const [services, setServices] = useState(() => initial.info.services.map((s) => ({ name: s.name, description: s.description, price: priceText(s), key: ++key })));
  const [prices, setPrices] = useState(() => initial.prices.map((s) => ({ name: s.name, price: priceText(s), key: ++key })));
  const priced = prices.filter((s) => s.name.trim() || s.price.trim());
  const [loyalty, setLoyalty] = useState({ ...initial.loyalty, stampsRequired: String(initial.loyalty.stampsRequired), labourOver: amount(initial.loyalty.labourOver), partsOver: amount(initial.loyalty.partsOver) });
  const [booking, setBooking] = useState({ ...initial.booking, dailyLimit: String(initial.booking.dailyLimit), leadDays: String(initial.booking.leadDays) });
  const [passportPrice, setPassportPrice] = useState(amount(initial.passportPrice));
  const [modelPrice, setModelPrice] = useState(amount(initial.modelPrice));
  const [dayOff, setDayOff] = useState('');
  const setDay = (n: number, d: { from: string; to: string } | null) => setBooking((x) => ({ ...x, days: x.days.map((y, i) => (i === n ? d : y)) }));
  const whole = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t) : -1);
  const filled = services.filter((s) => s.name.trim() || s.description.trim());
  const lines = (s: string) => [...new Set(s.split('\n').map((b) => b.trim()).filter(Boolean))];
  const line = (k: 'name' | 'phone' | 'email' | 'address' | 'hours' | 'website', label: string, type = 'text') => <Field label={label} error={errors[`info.${k}`]}>{(p) => <input {...p} type={type} value={info[k]} onChange={(e) => setInfo((x) => ({ ...x, [k]: e.target.value }))} />}</Field>;
  const limit = (k: 'labourOver' | 'partsOver', label: string) => <Field label={label} error={errors[`loyalty.${k}`] && 'Podaj kwotę, na przykład 250'}>{(p) => <input {...p} inputMode="decimal" value={loyalty[k]} onChange={(e) => setLoyalty((x) => ({ ...x, [k]: e.target.value }))} />}</Field>;
  return (
    <form className="page-list" noValidate onSubmit={(e) => { e.preventDefault(); void save(() => repository.saveSettings({ info: { ...info, brands: lines(brands), ebikeSystems: lines(systems), services: filled.map(({ name, description, price }) => ({ name, description, ...priceOf(price) })) }, prices: priced.map((s) => { const p = priceOf(s.price); return { name: s.name, price: p.price ?? -1, priceTo: p.priceTo }; }), loyalty: { ...loyalty, stampsRequired: Number(loyalty.stampsRequired) || 0, labourOver: grosze(loyalty.labourOver), partsOver: grosze(loyalty.partsOver) }, booking: { ...booking, dailyLimit: whole(booking.dailyLimit), leadDays: whole(booking.leadDays) }, passportPrice: grosze(passportPrice) ?? -1, modelPrice: grosze(modelPrice) ?? -1 }), 'Ustawienia zapisane.'); }}>
      <section className="card glass form"><h3>Firma</h3>
        {line('name', 'Nazwa serwisu')}
        <Field label="O serwisie" error={errors['info.about']} hint="Czym się zajmujesz i czego jesteś przedstawicielem.">{(p) => <textarea {...p} rows={3} value={info.about} onChange={(e) => setInfo((x) => ({ ...x, about: e.target.value }))} />}</Field>
        <div className="grid-2">{line('phone', 'Telefon', 'tel')}{line('email', 'E-mail', 'email')}{line('address', 'Adres')}{line('hours', 'Godziny otwarcia')}</div>
        {line('website', 'Strona internetowa', 'url')}
      </section>
      <section className="card glass form"><h3>Marki i systemy</h3><div className="grid-2"><Field label="Marki, których jesteś dealerem" error={errors['info.brands']} hint="Każda marka w osobnym wierszu.">{(p) => <textarea {...p} rows={5} value={brands} onChange={(e) => setBrands(e.target.value)} />}</Field><Field label="Systemy e-bike, które serwisujesz" error={errors['info.ebikeSystems']} hint="Każdy system w osobnym wierszu.">{(p) => <textarea {...p} rows={5} value={systems} onChange={(e) => setSystems(e.target.value)} />}</Field></div></section>
      <section className="card glass form"><h3>Usługi serwisu</h3>
        {services.map((s, row) => { const n = filled.indexOf(s); return <div key={s.key} className="plan-row services-row" role="group" aria-label={`Usługa ${row + 1}`}>
          <Field label="Nazwa usługi" error={n < 0 ? undefined : errors[`info.services.${n}.name`]}>{(p) => <input {...p} value={s.name} onChange={(e) => setServices((l) => l.map((x) => (x.key === s.key ? { ...x, name: e.target.value } : x)))} />}</Field>
          <Field label="Opis usługi">{(p) => <input {...p} value={s.description} onChange={(e) => setServices((l) => l.map((x) => (x.key === s.key ? { ...x, description: e.target.value } : x)))} />}</Field>
          <Field label="Cena (zł)" error={n >= 0 && (errors[`info.services.${n}.price`] || errors[`info.services.${n}.priceTo`]) ? '80 albo 30-50' : undefined}>{(p) => <input {...p} value={s.price} placeholder="Do wyceny" onChange={(e) => setServices((l) => l.map((x) => (x.key === s.key ? { ...x, price: e.target.value } : x)))} />}</Field>
          <button type="button" className="icon-button" aria-label={`Usuń usługę ${s.name || row + 1}`} onClick={() => setServices((l) => l.filter((x) => x.key !== s.key))}><Icon name="close" size={16} /></button>
        </div>; })}
        <button type="button" className="button" onClick={() => setServices((l) => [...l, { key: ++key, name: '', description: '', price: '' }])}><Icon name="plus" />Dodaj usługę</button>
      </section>
      <section className="card glass form" aria-label="Cennik"><h3>Cennik</h3><p className="hint">Te usługi dodasz do wizyty jednym wyborem, a kosztorys policzy się sam. Widełki wpisz jako 30-50, a dokładną kwotę ustalisz w wizycie. Klient widzi te ceny przy wyborze usługi.</p>
        {prices.map((s, row) => { const n = priced.indexOf(s); return <div key={s.key} className="plan-row price-row" role="group" aria-label={`Pozycja cennika ${row + 1}`}>
          <Field label="Nazwa" error={n < 0 ? undefined : errors[`prices.${n}.name`]}>{(p) => <input {...p} value={s.name} onChange={(e) => setPrices((l) => l.map((x) => (x.key === s.key ? { ...x, name: e.target.value } : x)))} />}</Field>
          <Field label="Cena (zł)" error={n >= 0 && (errors[`prices.${n}.price`] || errors[`prices.${n}.priceTo`]) ? '80 albo 30-50' : undefined}>{(p) => <input {...p} value={s.price} onChange={(e) => setPrices((l) => l.map((x) => (x.key === s.key ? { ...x, price: e.target.value } : x)))} />}</Field>
          <button type="button" className="icon-button" aria-label={`Usuń z cennika ${s.name || row + 1}`} onClick={() => setPrices((l) => l.filter((x) => x.key !== s.key))}><Icon name="close" size={16} /></button>
        </div>; })}
        <button type="button" className="button" onClick={() => setPrices((l) => [...l, { key: ++key, name: '', price: '' }])}><Icon name="plus" />Dodaj do cennika</button>
      </section>
      <section className="card glass form"><h3>Zapisy na serwis</h3>
        <label className="check"><input type="checkbox" checked={booking.enabled} onChange={(e) => setBooking((x) => ({ ...x, enabled: e.target.checked }))} /><span>Klienci mogą wybierać termin w aplikacji</span></label>
        <div className="grid-2">
          <Field label="Ile rowerów przyjmujesz dziennie" error={errors['booking.dailyLimit']} hint="Klient nie zapisze się ponad ten limit. Ty możesz.">{(p) => <input {...p} inputMode="numeric" value={booking.dailyLimit} onChange={(e) => setBooking((x) => ({ ...x, dailyLimit: e.target.value }))} />}</Field>
          <Field label="Ile dni wcześniej trzeba się zapisać" error={errors['booking.leadDays']} hint="1 oznacza najwcześniej jutro.">{(p) => <input {...p} inputMode="numeric" value={booking.leadDays} onChange={(e) => setBooking((x) => ({ ...x, leadDays: e.target.value }))} />}</Field>
        </div>
        <div className="open-days">{WEEKDAYS.map((name, n) => { const d = booking.days[n]; const error = errors[`booking.days.${n}.to`] ?? errors[`booking.days.${n}.from`]; return <div key={name} role="group" aria-label={name}>
          <label className="check"><input type="checkbox" checked={Boolean(d)} onChange={(e) => setDay(n, e.target.checked ? { from: '09:00', to: '18:00' } : null)} /><span>{name}</span></label>
          {d ? <><input type="time" aria-label={`${name}, od`} aria-invalid={error ? true : undefined} value={d.from} onChange={(e) => setDay(n, { ...d, from: e.target.value })} /><input type="time" aria-label={`${name}, do`} aria-invalid={error ? true : undefined} value={d.to} onChange={(e) => setDay(n, { ...d, to: e.target.value })} /></> : <span className="muted">Bez przyjęć</span>}
          {error && <p className="field-error">{error}</p>}
        </div>; })}</div>
        <Field label="Dodatkowy dzień wolny" hint="Święta ustawowe są już uwzględnione. Urlopy, dłuższe przerwy i blokady dodasz w kalendarzu.">{(p) => <div className="row"><input {...p} type="date" value={dayOff} onChange={(e) => setDayOff(e.target.value)} /><button type="button" className="button" disabled={!dayOff || booking.closed.includes(dayOff)} onClick={() => { setBooking((x) => ({ ...x, closed: [...x.closed, dayOff].sort() })); setDayOff(''); }}>Dodaj</button></div>}</Field>
        {booking.closed.length > 0 && <ul className="row wrap">{booking.closed.map((d) => <li key={d}><button type="button" className="chip chip-tall" aria-label={`Usuń dzień wolny ${formatDate(d)}`} onClick={() => setBooking((x) => ({ ...x, closed: x.closed.filter((y) => y !== d) }))}>{formatDate(d)}<Icon name="close" size={14} /></button></li>)}</ul>}
      </section>
      <section className="card glass form"><h3>Karta lojalnościowa</h3>
        <label className="check"><input type="checkbox" checked={loyalty.enabled} onChange={(e) => setLoyalty((x) => ({ ...x, enabled: e.target.checked }))} /><span>Karta jest włączona</span></label>
        <div className="grid-2">{limit('labourOver', 'Pieczątka za robociznę powyżej (zł)')}{limit('partsOver', 'Pieczątka za części powyżej (zł)')}</div>
        <p className="hint">Wystarczy spełnić jeden warunek. Jedna naprawa daje najwyżej jedną pieczątkę. Puste pole wyłącza warunek.</p>
        <Field label="Liczba pieczątek do nagrody" error={errors['loyalty.stampsRequired']}>{(p) => <input {...p} inputMode="numeric" value={loyalty.stampsRequired} onChange={(e) => setLoyalty((x) => ({ ...x, stampsRequired: e.target.value }))} />}</Field>
        <Field label="Nagroda" error={errors['loyalty.reward']}>{(p) => <input {...p} value={loyalty.reward} onChange={(e) => setLoyalty((x) => ({ ...x, reward: e.target.value }))} />}</Field>
      </section>
      <section className="card glass form"><h3>Płatne dodatki do roweru</h3>
        <Field label="Cena cyfrowego paszportu (zł)" error={errors.passportPrice && 'Podaj kwotę co najmniej 1 zł'} hint="Jednorazowo za rower. Zmiana nie dotyczy złożonych już zamówień.">{(p) => <input {...p} inputMode="decimal" value={passportPrice} onChange={(e) => setPassportPrice(e.target.value)} />}</Field>
        <Field label="Cena modelu „Twój rower w 3D” (zł)" error={errors.modelPrice && 'Podaj kwotę co najmniej 1 zł'} hint="Jednorazowo za rower. Zmiana nie dotyczy złożonych już zamówień.">{(p) => <input {...p} inputMode="decimal" value={modelPrice} onChange={(e) => setModelPrice(e.target.value)} />}</Field>
      </section>
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : 'Zapisz ustawienia'}</button>
    </form>
  );
}
