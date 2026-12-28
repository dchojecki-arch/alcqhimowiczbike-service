import { useState } from 'react';
import { toServiceError } from '../data/query';
import type { AccountClient } from '../data/repository';
import type { User } from '../domain/entities';
import type { Notify } from '../ui/context';
import { Icon } from '../ui/Icon';
import { Field, Modal } from '../ui/primitives';

export function AccountMenu({ user, account, notify, onLeave }: { user: User; account: AccountClient; notify: Notify; onLeave: () => void }) {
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
          <form className="form" noValidate onSubmit={(e) => void change(e)}>
            <h3>Zmień hasło</h3>
            <Field label="Obecne hasło" error={errors.current}>{(p) => <input {...p} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}</Field>
            <Field label="Nowe hasło" error={errors.next} hint="Co najmniej 10 znaków. Po zmianie zalogujesz się ponownie na wszystkich urządzeniach.">{(p) => <input {...p} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}</Field>
            {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
            <button type="submit" className="button" disabled={busy}>{busy ? 'Zapisywanie' : 'Zmień hasło'}</button>
          </form>
        </div>
      </Modal>}
    </>
  );
}
