import { useState } from 'react';
import { useQuery } from '../../data/query';
import { WEEKDAYS } from '../../domain/workshop';
import { CHANNEL_LABELS, CHANNELS, type ShopSettings } from '../../domain/shop';
import { formatDate, parseMoney } from '../../ui/format';
import { Icon } from '../../ui/Icon';
import { Field, QueryView } from '../../ui/primitives';
import { useShell, useSave } from '../context';

export function ShopPage() {
  const { repository } = useShell();
  const settings = useQuery('settings', () => repository.getSettings());
  const channels = useQuery('channels', () => repository.getChannels());
  return (
    <div className="page"><div className="page-inner narrow">
      <header className="page-head"><div><h2>Ustawienia serwisu</h2><p className="muted">Dane firmy, marki i usługi widać na ekranie przed logowaniem.</p></div></header>
      <QueryView query={settings} lines={8}>{(s) => <SettingsForm initial={s} />}</QueryView>
      <section className="card glass"><h3>Kanały powiadomień</h3>
        <QueryView query={channels} lines={2}>{(c) => <dl className="facts"><div><dt>W aplikacji</dt><dd>Działa</dd></div>{CHANNELS.map((k) => <div key={k}><dt>{CHANNEL_LABELS[k]}</dt><dd>{c[k] ? 'Podłączony' : 'Niepodłączony. Wiadomości nie wychodzą.'}</dd></div>)}</dl>}</QueryView>
        <p className="hint">Dostawcę SMS i e-mail podłącza się na serwerze aplikacji. Do klienta wychodzą: kosztorys do decyzji, umówiony, zmieniony lub odwołany termin, przypomnienie dzień przed wizytą, rower gotowy do odbioru, przypomnienie o przeglądzie i wiadomość od serwisu.</p>
      </section>
    </div></div>
  );
}

let key = 0;
const amount = (v: number | null) => (v === null ? '' : (v / 100).toFixed(2).replace(/\.00$/, '').replace('.', ','));
/** Błędny tekst staje się -1, więc odrzuca go wspólna walidacja. */
const grosze = (t: string) => { const v = parseMoney(t); return v === undefined ? -1 : v; };
function SettingsForm({ initial }: { initial: ShopSettings }) {
  const { repository } = useShell();
  const { busy, errors, save } = useSave();
  const [info, setInfo] = useState(initial.info);
  const [brands, setBrands] = useState(initial.info.brands.join('\n'));
  const [systems, setSystems] = useState(initial.info.ebikeSystems.join('\n'));
  const [services, setServices] = useState(() => initial.info.services.map((s) => ({ ...s, key: ++key })));
  const [loyalty, setLoyalty] = useState({ ...initial.loyalty, stampsRequired: String(initial.loyalty.stampsRequired), labourOver: amount(initial.loyalty.labourOver), partsOver: amount(initial.loyalty.partsOver) });
  const [booking, setBooking] = useState({ ...initial.booking, dailyLimit: String(initial.booking.dailyLimit), leadDays: String(initial.booking.leadDays) });
  const [dayOff, setDayOff] = useState('');
  const setDay = (n: number, d: { from: string; to: string } | null) => setBooking((x) => ({ ...x, days: x.days.map((y, i) => (i === n ? d : y)) }));
  const whole = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t) : -1);
  const filled = services.filter((s) => s.name.trim() || s.description.trim());
  const lines = (s: string) => [...new Set(s.split('\n').map((b) => b.trim()).filter(Boolean))];
  const line = (k: 'name' | 'phone' | 'email' | 'address' | 'hours' | 'website', label: string, type = 'text') => <Field label={label} error={errors[`info.${k}`]}>{(p) => <input {...p} type={type} value={info[k]} onChange={(e) => setInfo((x) => ({ ...x, [k]: e.target.value }))} />}</Field>;
  const limit = (k: 'labourOver' | 'partsOver', label: string) => <Field label={label} error={errors[`loyalty.${k}`] && 'Podaj kwotę, na przykład 250'}>{(p) => <input {...p} inputMode="decimal" value={loyalty[k]} onChange={(e) => setLoyalty((x) => ({ ...x, [k]: e.target.value }))} />}</Field>;
  return (
    <form className="page-list" noValidate onSubmit={(e) => { e.preventDefault(); void save(() => repository.saveSettings({ info: { ...info, brands: lines(brands), ebikeSystems: lines(systems), services: filled.map(({ name, description }) => ({ name, description })) }, loyalty: { ...loyalty, stampsRequired: Number(loyalty.stampsRequired) || 0, labourOver: grosze(loyalty.labourOver), partsOver: grosze(loyalty.partsOver) }, booking: { ...booking, dailyLimit: whole(booking.dailyLimit), leadDays: whole(booking.leadDays) } }), 'Ustawienia zapisane.'); }}>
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
          <button type="button" className="icon-button" aria-label={`Usuń usługę ${s.name || row + 1}`} onClick={() => setServices((l) => l.filter((x) => x.key !== s.key))}><Icon name="close" size={16} /></button>
        </div>; })}
        <button type="button" className="button" onClick={() => setServices((l) => [...l, { key: ++key, name: '', description: '' }])}><Icon name="plus" />Dodaj usługę</button>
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
        <Field label="Dodatkowy dzień wolny" hint="Święta ustawowe są już uwzględnione. Tu dodaj urlop albo inny dzień bez przyjęć.">{(p) => <div className="row"><input {...p} type="date" value={dayOff} onChange={(e) => setDayOff(e.target.value)} /><button type="button" className="button" disabled={!dayOff || booking.closed.includes(dayOff)} onClick={() => { setBooking((x) => ({ ...x, closed: [...x.closed, dayOff].sort() })); setDayOff(''); }}>Dodaj</button></div>}</Field>
        {booking.closed.length > 0 && <ul className="row wrap">{booking.closed.map((d) => <li key={d}><button type="button" className="chip chip-tall" aria-label={`Usuń dzień wolny ${formatDate(d)}`} onClick={() => setBooking((x) => ({ ...x, closed: x.closed.filter((y) => y !== d) }))}>{formatDate(d)}<Icon name="close" size={14} /></button></li>)}</ul>}
      </section>
      <section className="card glass form"><h3>Karta lojalnościowa</h3>
        <label className="check"><input type="checkbox" checked={loyalty.enabled} onChange={(e) => setLoyalty((x) => ({ ...x, enabled: e.target.checked }))} /><span>Karta jest włączona</span></label>
        <div className="grid-2">{limit('labourOver', 'Pieczątka za robociznę powyżej (zł)')}{limit('partsOver', 'Pieczątka za części powyżej (zł)')}</div>
        <p className="hint">Wystarczy spełnić jeden warunek. Jedna naprawa daje najwyżej jedną pieczątkę. Puste pole wyłącza warunek.</p>
        <Field label="Liczba pieczątek do nagrody" error={errors['loyalty.stampsRequired']}>{(p) => <input {...p} inputMode="numeric" value={loyalty.stampsRequired} onChange={(e) => setLoyalty((x) => ({ ...x, stampsRequired: e.target.value }))} />}</Field>
        <Field label="Nagroda" error={errors['loyalty.reward']}>{(p) => <input {...p} value={loyalty.reward} onChange={(e) => setLoyalty((x) => ({ ...x, reward: e.target.value }))} />}</Field>
      </section>
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : 'Zapisz ustawienia'}</button>
    </form>
  );
}
