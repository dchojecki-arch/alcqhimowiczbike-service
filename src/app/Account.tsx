import { useState } from 'react';
import { toServiceError } from '../data/query';
import type { AccountClient } from '../data/repository';
import type { User } from '../domain/entities';
import type { Notify } from '../ui/context';
import { Icon } from '../ui/Icon';
import { Field, Modal } from '../ui/primitives';
import type { LocalData } from './backend';
import { dataNote, DataSwitch } from './DataSwitch';

export function AccountMenu({ user, account, notify, onLeave, data, onData }: { user: User; account: AccountClient; notify: Notify; onLeave: () => void; data?: LocalData; onData: (own: boolean) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function leave() { try { await account.logout(); onLeave(); } catch (e) { notify(toServiceError(e).message, 'error'); } }
  async function change(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try { await account.changePassword({ current, next }); onLeave(); }
    catch (x) { const s = toServiceError(x); setErrors(Object.keys(s.fields).length ? s.fields : { form: s.message }); setBusy(false); }
  }
  return (
    <>
      <button type="button" className="icon-button" aria-label="Konto" onClick={() => setOpen(true)}><Icon name="user" /></button>
      {open && <Modal label="Konto" className="dialog" onClose={() => setOpen(false)}>
        <header className="panel-head"><div className="panel-title"><h2>{user.name}</h2><p className="muted">{user.role === 'technician' ? 'Konto serwisanta' : 'Konto klienta'}</p></div><button type="button" className="icon-button" aria-label="Zamknij konto" onClick={() => setOpen(false)}><Icon name="close" /></button></header>
        <div className="panel-scroll stack">
          <button type="button" className="button button-wide" onClick={() => void leave()}>Wyloguj się</button>
          {data && <section className="stack-tight"><h3>Dane w aplikacji</h3><DataSwitch data={data} onChange={onData} /><p className="hint">{dataNote(data)}</p>{data.own && user.role === 'technician' && <Clear data={data} notify={notify} onDone={onLeave} />}</section>}
          {!(data?.own && user.role === 'technician') && <form className="form" noValidate onSubmit={(e) => void change(e)}>
            <h3>Zmień hasło</h3>
            <Field label="Obecne hasło" error={errors.current}>{(p) => <input {...p} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}</Field>
            <Field label="Nowe hasło" error={errors.next} hint="Co najmniej 10 znaków. Po zmianie zalogujesz się ponownie na wszystkich urządzeniach.">{(p) => <input {...p} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}</Field>
            {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
            <button type="submit" className="button" disabled={busy}>{busy ? 'Zapisywanie' : 'Zmień hasło'}</button>
          </form>}
        </div>
      </Modal>}
    </>
  );
}

function Clear({ data, notify, onDone }: { data: LocalData; notify: Notify; onDone: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  async function clear() {
    setBusy(true);
    try { await data.clear(); onDone(); } catch (e) { notify(toServiceError(e).message, 'error'); setBusy(false); }
  }
  if (!asking) return <button type="button" className="button" onClick={() => setAsking(true)}>Usuń wszystkie własne dane</button>;
  return (
    <div className="note" role="group" aria-label="Potwierdzenie usunięcia"><p>Znikną wszyscy wpisani klienci, rowery, naprawy, zdjęcia i ustawienia firmy. Tego nie da się cofnąć.</p>
      <div className="row wrap"><button type="button" className="button" disabled={busy} onClick={() => void clear()}>{busy ? 'Usuwanie' : 'Usuń na zawsze'}</button><button type="button" className="button button-primary" disabled={busy} onClick={() => setAsking(false)}>Zostaw dane</button></div>
    </div>
  );
}
