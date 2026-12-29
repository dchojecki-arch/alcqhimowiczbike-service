import { useEffect, useRef, useState } from 'react';
import { toServiceError, useQuery } from '../data/query';
import type { ShopInfo } from '../domain/shop';
import { Logo } from '../ui/Logo';
import { ErrorNote, Field, Skeleton } from '../ui/primitives';
import type { AppBackend } from './backend';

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
      {backend.demo && <DemoEntry backend={backend} demo={backend.demo} onEnter={onEnter} />}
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

/** Znacznik w adresie, z którym platforma odsyła właściciela po zalogowaniu. */
export const OWNER_RETURN = 'wlasciciel';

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
  const owner = backend.account.ownerLogin;
  async function enterAsOwner() {
    setBusy(true);
    try { await owner!(); onEnter(); }
    catch (x) { setErrors({ owner: toServiceError(x).message }); setBusy(false); }
  }
  // Powrót z logowania na platformie: wejście kończy się samo, bez drugiego kliknięcia.
  const returning = useRef(false);
  useEffect(() => {
    if (!owner || returning.current || !new URLSearchParams(location.search).has(OWNER_RETURN)) return;
    returning.current = true;
    const url = new URL(location.href); url.searchParams.delete(OWNER_RETURN); history.replaceState(null, '', url);
    void enterAsOwner();
  });
  return (
    <section id="logowanie" className="login glass" aria-labelledby="login-title">
      <form className="form" noValidate onSubmit={(e) => void submit(e)}>
        <div><h2 id="login-title">Zaloguj się</h2><p className="muted">Numer klienta i hasło dostajesz w serwisie przy pierwszej wizycie.</p></div>
        <Field label="Numer klienta" error={errors.login}>{(p) => <input {...p} name="username" autoComplete="username" autoCapitalize="characters" spellCheck={false} placeholder="KL-000000" value={login} onChange={(e) => setLogin(e.target.value)} />}</Field>
        <Field label="Hasło" error={errors.password}>{(p) => <input {...p} name="password" type={show ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        <label className="check"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /><span>Pokaż hasło</span></label>
        {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
        <button type="submit" className="button button-primary button-wide" disabled={busy}>{busy ? 'Logowanie' : 'Zaloguj się'}</button>
        {errors.owner && <p className="field-error" role="alert">{errors.owner}</p>}
        <p className="hint">Jeden numer otwiera wszystkie Twoje rowery. Nie pamiętasz hasła? Serwis wygeneruje nowe. Serwisant wpisuje swój login zamiast numeru.</p>
      </form>
      {owner && <button type="button" className="link-button" disabled={busy} onClick={() => void enterAsOwner()}>Wejście właściciela serwisu</button>}
      {backend.demo && <p className="hint">Dane do wypróbowania logowania: klient {backend.demo.client.login}, hasło {backend.demo.client.password}. Serwis {backend.demo.technician.login}, hasło {backend.demo.technician.password}.</p>}
    </section>
  );
}

const DEMO_ROLES = [
  ['client', 'Wejdź jako klient', 'Anna Nowak i jej rowery. Zobacz kosztorys do akceptacji, paszport, kartę i zgłoś problem.'],
  ['technician', 'Wejdź jako właściciel serwisu', 'Klienci, diagnoza, kosztorysy, gwarancje, powiadomienia i ustawienia firmy.'],
] as const;

/** Tylko wersja demonstracyjna: oba panele bez przepisywania haseł. */
function DemoEntry({ backend, demo, onEnter }: { backend: AppBackend; demo: NonNullable<AppBackend['demo']>; onEnter: () => void }) {
  const [busy, setBusy] = useState(false);
  async function enter(role: keyof typeof demo) { setBusy(true); try { await backend.account.login(demo[role].login, demo[role].password); onEnter(); } catch { setBusy(false); } }
  return (
    <section className="demo-entry" aria-labelledby="demo-title">
      <div><h2 id="demo-title">Obejrzyj aplikację</h2><p className="muted">Dane są demonstracyjne. Zmiany widać w obu panelach, a odświeżenie strony przywraca stan początkowy.</p></div>
      <div className="demo-roles">{DEMO_ROLES.map(([role, label, text]) => <button key={role} type="button" className="glass" disabled={busy} onClick={() => void enter(role)}><strong>{label}</strong><span>{text}</span></button>)}</div>
    </section>
  );
}
