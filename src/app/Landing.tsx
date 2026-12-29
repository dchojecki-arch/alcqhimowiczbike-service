import { useState } from 'react';
import { toServiceError, useQuery } from '../data/query';
import type { ShopInfo } from '../domain/shop';
import { Logo } from '../ui/Logo';
import { ErrorNote, Field, Skeleton } from '../ui/primitives';
import type { AppBackend, LocalData } from './backend';
import { dataNote, DataSwitch } from './DataSwitch';

/** Wyraźnie oznaczone puste miejsce. Danych firmy nie wolno zmyślać. */
const Missing = ({ children }: { children: string }) => <span className="missing">{children}</span>;

const BENEFITS = [
  ['Rower w 3D', 'Klikasz część i widzisz jej stan, historię i zdjęcia.'],
  ['Kosztorys do akceptacji', 'Naprawa rusza dopiero po Twojej zgodzie.'],
  ['Paszport roweru', 'Historia i gwarancja w jednym dokumencie, także do sprzedaży.'],
  ['Karta lojalnościowa', 'Pieczątki za wizyty zbierają się same.'],
] as const;

export function Landing({ backend, onEnter }: { backend: AppBackend; onEnter: () => void }) {
  const info = useQuery('shop', () => backend.account.getShopInfo());
  const d = info.data;
  return (
    <main className="landing">
      <header className="landing-hero">
        <img src="./landing-ktm.webp" alt="Rower KTM Scarp Prime" width={1600} height={887} />
        <div className="landing-title">
          <p className="landing-name"><Logo /></p>
          <h1>Cała historia Twojego roweru w jednym miejscu</h1>
          {d?.about && <p className="landing-lead">{d.about}</p>}
        </div>
      </header>
      {backend.data && <LocalEntry data={backend.data} onEnter={onEnter} />}
      {d && <div className="landing-brands">
        <section aria-labelledby="l-brands"><h2 id="l-brands">Autoryzowany dealer</h2><Names items={d.brands} empty="Lista marek do uzupełnienia" /></section>
        <section aria-labelledby="l-ebike"><h2 id="l-ebike">Centrum serwisowe e-bike</h2><Names items={d.ebikeSystems} empty="Lista systemów do uzupełnienia" /></section>
      </div>}
      <Login backend={backend} onEnter={onEnter} />
      <div className="landing-about">{d ? <About info={d} /> : info.state === 'error' ? <ErrorNote error={info.error} onRetry={info.retry} /> : <Skeleton lines={6} />}</div>
    </main>
  );
}

const Names = ({ items, empty }: { items: string[]; empty: string }) => items.length ? <ul className="brand-list">{items.map((b) => <li key={b}>{b}</li>)}</ul> : <p><Missing>{empty}</Missing></p>;

function About({ info }: { info: ShopInfo }) {
  const contact = [['Telefon', info.phone && <a href={`tel:${info.phone.replace(/[^+\d]/g, '')}`}>{info.phone}</a>], ['E-mail', info.email && <a href={`mailto:${info.email}`}>{info.email}</a>], ['Adres', info.address], ['Godziny', info.hours], ...(info.website ? [['Strona', <a key="w" href={info.website} target="_blank" rel="noreferrer">{info.website.replace(/^https?:\/\/|\/$/g, '')}</a>] as const] : [])] as const;
  return (
    <>
      <section aria-labelledby="l-services"><h2 id="l-services">Usługi serwisu</h2>
        {info.services.length ? <dl className="service-list">{info.services.map((s) => <div key={s.name}><dt>{s.name}</dt><dd>{s.description}</dd></div>)}</dl> : <p><Missing>Lista usług do uzupełnienia</Missing></p>}
      </section>
      <section aria-labelledby="l-app"><h2 id="l-app">Co znajdziesz po zalogowaniu</h2><dl className="service-list">{BENEFITS.map(([t, x]) => <div key={t}><dt>{t}</dt><dd>{x}</dd></div>)}</dl></section>
      <section aria-labelledby="l-contact"><h2 id="l-contact">Kontakt</h2><dl className="facts">{contact.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || <Missing>Do uzupełnienia</Missing>}</dd></div>)}</dl></section>
    </>
  );
}

function Login({ backend, onEnter }: { backend: AppBackend; onEnter: () => void }) {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try { await backend.account.login(login, password); onEnter(); }
    catch (x) { const s = toServiceError(x); setErrors(Object.keys(s.fields).length ? s.fields : { form: s.message }); setBusy(false); }
  }
  return (
    <section id="logowanie" className="login glass" aria-labelledby="login-title">
      <form className="form" noValidate onSubmit={(e) => void submit(e)}>
        <div><h2 id="login-title">Zaloguj się</h2><p className="muted">Numer roweru i hasło dostajesz w serwisie przy pierwszej wizycie.</p></div>
        <Field label="Numer roweru" error={errors.login}>{(p) => <input {...p} name="username" autoComplete="username" autoCapitalize="characters" spellCheck={false} placeholder="BK-0000-0000" value={login} onChange={(e) => setLogin(e.target.value)} />}</Field>
        <Field label="Hasło" error={errors.password}>{(p) => <input {...p} name="password" type={show ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        <label className="check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /><span>Pokaż hasło</span></label>
        {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
        <button type="submit" className="button button-primary button-wide" disabled={busy}>{busy ? 'Logowanie' : 'Zaloguj się'}</button>
        <p className="hint">Masz kilka rowerów? Wystarczy numer jednego z nich. Nie pamiętasz hasła? Serwis wygeneruje nowe. Serwisant wpisuje swój login zamiast numeru.</p>
      </form>
      {backend.data?.logins && <p className="hint">Dane do wypróbowania logowania: klient {backend.data.logins.client.login}, hasło {backend.data.logins.client.password}. Serwis {backend.data.logins.technician.login}, hasło {backend.data.logins.technician.password}.</p>}
      {backend.data?.own && <p className="hint">Zalogujesz się tu jako klient numerem roweru i hasłem, które aplikacja pokaże po dodaniu roweru.</p>}
    </section>
  );
}

const DEMO_ROLES = [
  ['client', 'Wejdź jako klient', 'Anna Nowak i jej rowery. Zobacz kosztorys do akceptacji, paszport, kartę i zgłoś problem.'],
  ['technician', 'Wejdź jako właściciel serwisu', 'Klienci, diagnoza, kosztorysy, gwarancje, powiadomienia i ustawienia firmy.'],
] as const;

/** Tylko wersja bez serwera: wybór danych i wejście bez przepisywania haseł. */
function LocalEntry({ data, onEnter }: { data: LocalData; onEnter: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(work: () => Promise<void>) { setBusy(true); try { await work(); onEnter(); } catch (e) { setError(toServiceError(e).message); setBusy(false); } }
  const roles = data.own ? [['technician', 'Wejdź do serwisu', 'Dodaj klienta i rower, przyjmij go na serwis i zapisz naprawę. Panel klienta otworzysz potem przyciskiem na górze.'] as const] : DEMO_ROLES;
  return (
    <section className="demo-entry" aria-labelledby="demo-title">
      <div><h2 id="demo-title">{data.own ? 'Twoje dane' : 'Obejrzyj aplikację'}</h2><DataSwitch data={data} onChange={(own) => run(() => data.use(own))} /><p className="muted">{dataNote(data)}</p></div>
      <div className="demo-roles">{roles.map(([role, label, text]) => <button key={role} type="button" className="glass" disabled={busy} onClick={() => void run(() => data.enter(role))}><strong>{label}</strong><span>{text}</span></button>)}</div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </section>
  );
}
