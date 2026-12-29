import { useState } from 'react';
import { useQuery } from '../../data/query';
import { BICYCLE_TYPE_LABELS, SERVICE_TYPE_LABELS } from '../../domain/entities';
import { requireRegistryEntry } from '../../domain/registry';
import { INSPECTION_STATES, inspectionState, type InspectionState, type WarrantyInspection } from '../../domain/shop';
import { formatDate, formatKm, localToday } from '../../ui/format';
import { Icon } from '../../ui/Icon';
import { EmptyNote, Field, Modal, QueryView, StatusBadge } from '../../ui/primitives';
import { useApp, useSave } from '../context';

const partName = (id: string) => requireRegistryEntry(id).displayName;
const TONE: Record<InspectionState, string> = { DONE: 'good', SOON: 'wait', OVERDUE: 'bad', PLANNED: 'muted' };

export function PassportPage() {
  const { repository, overview, version, saveFile, notify, demo } = useApp();
  const b = overview.bicycle;
  const passport = useQuery(`passport/${b.id}`, () => repository.getPassport(b.id), version);
  const [busy, setBusy] = useState(false);
  async function download() {
    if (!passport.data) return;
    setBusy(true);
    try { const { buildPassportPdf } = await import('../../ui/pdf'); await saveFile(`paszport-roweru-${b.model.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`, await buildPassportPdf(passport.data, demo)); }
    catch { notify('Nie udało się zapisać paszportu.', 'error'); }
    setBusy(false);
  }
  return (
    <div className="page"><div className="page-inner">
      <header className="page-head"><div><h2>Paszport roweru</h2><p className="muted">Tożsamość, gwarancja i historia serwisowa w jednym dokumencie.</p></div></header>
      <QueryView query={passport} lines={8}>{(p) => (
        <div className="passport">
          <section className="passport-cover">
            <div><p>{BICYCLE_TYPE_LABELS[p.bicycle.type]}</p><h3>{p.bicycle.brand} {p.bicycle.model}</h3></div>
            <dl>{([['Rok', p.bicycle.year ? String(p.bicycle.year) : 'Brak danych'], ['Przebieg', formatKm(p.bicycle.mileage)], ['Numer seryjny', p.bicycle.serialNumber ?? 'Brak danych'], ['Numer ramy', p.bicycle.frameNumber ?? 'Brak danych'], ['Wpisy serwisowe', String(p.entries.length)]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </section>
          <section className="card glass"><h3>Sprzedajesz rower?</h3><p>Pobierz paszport w PDF i przekaż go kupującemu. Dokument nie zawiera Twoich danych, kosztów napraw ani numeru do logowania. Zanim go wyślesz, przejrzyj opisy w historii.</p><button type="button" className="button button-primary" disabled={busy} onClick={() => void download()}><Icon name="download" />{busy ? 'Tworzenie PDF' : 'Pobierz paszport PDF'}</button></section>
          <Warranties />
          <section className="card glass"><h3>Stan części</h3>{p.components.length ? <ul className="sub-parts plain">{p.components.map((c) => <li key={c.componentId}><span>{partName(c.componentId)}{(c.manufacturer || c.model) && <small>{[c.manufacturer, c.model].filter(Boolean).join(' ')}</small>}</span><StatusBadge status={c.status} /></li>)}</ul> : <p className="muted">Brak zapisanych danych.</p>}</section>
          <section className="card glass"><h3>Historia serwisowa</h3>{p.entries.length ? <ul className="recent">{p.entries.map((e, i) => <li key={i}><time dateTime={e.date}>{formatDate(e.date)}</time><span><strong>{partName(e.componentId)}</strong><br />{SERVICE_TYPE_LABELS[e.serviceType]}. {e.description} <small>{formatKm(e.mileage)}</small></span></li>)}</ul> : <p className="muted">Brak wpisów.</p>}</section>
        </div>
      )}</QueryView>
    </div></div>
  );
}

function Warranties() {
  const { repository, overview, version, can } = useApp();
  const b = overview.bicycle;
  const list = useQuery(`warranties/${b.id}`, () => repository.getWarranties(b.id), version);
  const [adding, setAdding] = useState(false);
  const [doing, setDoing] = useState<WarrantyInspection | null>(null);
  const today = localToday();
  return (
    <section className="card glass"><div className="card-head"><h3>Gwarancja i przeglądy</h3>{can('shop:manage') && !adding && <button type="button" className="button" onClick={() => setAdding(true)}><Icon name="plus" />Dodaj gwarancję</button>}</div>
      {adding && <WarrantyForm onClose={() => setAdding(false)} />}
      <QueryView query={list} lines={3}>{(rows) => rows.length ? <div className="page-list">{rows.map((w) => (
        <article key={w.id} className="warranty">
          <header className="card-head"><div><h4>{w.title}{w.provider ? `, ${w.provider}` : ''}</h4><p className="muted">{formatDate(w.startsAt)} do {formatDate(w.endsAt)}</p></div><span className="tag" data-tone={w.endsAt < today ? 'bad' : 'good'}>{w.endsAt < today ? 'Wygasła' : 'Aktywna'}</span></header>
          {w.terms && <p className="muted">{w.terms}</p>}
          <p>Wykonane przeglądy: {w.inspections.filter((i) => i.doneAt).length} z {w.inspections.length}</p>
          <ul className="inspections">{w.inspections.map((i) => { const s = inspectionState(i, today, b.mileage); return (
            <li key={i.id}><div><p className="item-name">{i.name}</p><p className="muted">{i.doneAt ? `${formatDate(i.doneAt)}, ${formatKm(i.doneMileage)}` : `Do ${formatDate(i.dueDate)}${i.dueMileage !== null ? ` lub ${formatKm(i.dueMileage)}` : ''}`}</p>{i.note && <p>{i.note}</p>}</div><div className="inspection-end"><span className="tag" data-tone={TONE[s]}>{INSPECTION_STATES[s]}</span>{!i.doneAt && can('shop:manage') && <button type="button" className="button" onClick={() => setDoing(i)}>Zapisz przegląd</button>}</div></li>
          ); })}</ul>
        </article>
      ))}</div> : !adding && <EmptyNote title="Brak zapisanej gwarancji">{can('shop:manage') ? 'Dodaj okres gwarancji i terminy przeglądów, a klient dostanie przypomnienia.' : 'Serwis doda ją razem z terminami przeglądów.'}</EmptyNote>}</QueryView>
      {doing && <InspectionForm inspection={doing} onClose={() => setDoing(null)} />}
    </section>
  );
}

function InspectionForm({ inspection: i, onClose }: { inspection: WarrantyInspection; onClose: () => void }) {
  const { repository, overview } = useApp();
  const { busy, errors, save } = useSave();
  const [doneAt, setDoneAt] = useState(localToday());
  const [km, setKm] = useState(String(overview.bicycle.mileage));
  const [note, setNote] = useState('');
  return (
    <Modal label={i.name} className="dialog" onClose={onClose}>
      <form className="form dialog-body" noValidate onSubmit={(e) => { e.preventDefault(); void save(() => repository.completeInspection({ id: i.id, doneAt, doneMileage: /^\d+$/.test(km.trim()) ? Number(km) : -1, note }), 'Przegląd zapisany w paszporcie.').then((r) => { if (r) onClose(); }); }}>
        <h2>{i.name}</h2>
        <div className="grid-2">
          <Field label="Data przeglądu" error={errors.doneAt}>{(p) => <input {...p} type="date" max={localToday()} value={doneAt} onChange={(e) => setDoneAt(e.target.value)} />}</Field>
          <Field label="Przebieg (km)" error={errors.doneMileage && 'Podaj pełne kilometry'}>{(p) => <input {...p} inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)} />}</Field>
        </div>
        <Field label="Wynik przeglądu" error={errors.note}>{(p) => <textarea {...p} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
        <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : 'Zapisz przegląd'}</button><button type="button" className="button" onClick={onClose}>Anuluj</button></div>
      </form>
    </Modal>
  );
}

let planKey = 0;
function WarrantyForm({ onClose }: { onClose: () => void }) {
  const { repository, overview } = useApp();
  const { busy, errors, save } = useSave();
  const [f, setF] = useState({ title: 'Gwarancja na rower', provider: '', startsAt: localToday(), endsAt: '', terms: '' });
  const [plan, setPlan] = useState([{ key: ++planKey, name: '', dueDate: '', km: '' }]);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const upd = (key: number, p: object) => setPlan((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
  // Puste wiersze pomijamy, więc numery pól w błędach odnoszą się do wypełnionych.
  const filled = plan.filter((x) => x.name.trim() || x.dueDate || x.km.trim());
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (await save(() => repository.addWarranty({ bicycleId: overview.bicycle.id, title: f.title, provider: f.provider.trim() || null, startsAt: f.startsAt, endsAt: f.endsAt, terms: f.terms.trim() || null, inspections: filled.map((x) => ({ name: x.name, dueDate: x.dueDate, dueMileage: !x.km.trim() ? null : /^\d+$/.test(x.km.trim()) ? Number(x.km) : -1 })) }), 'Gwarancja dodana. Klient dostał powiadomienie.')) onClose();
  }
  return (
    <form className="form part-fields" noValidate aria-label="Nowa gwarancja" onSubmit={(e) => void submit(e)}>
      <div className="grid-2">
        <Field label="Nazwa" error={errors.title}>{(p) => <input {...p} value={f.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
        <Field label="Gwarant" error={errors.provider}>{(p) => <input {...p} value={f.provider} onChange={(e) => set({ provider: e.target.value })} />}</Field>
        <Field label="Od" error={errors.startsAt}>{(p) => <input {...p} type="date" value={f.startsAt} onChange={(e) => set({ startsAt: e.target.value })} />}</Field>
        <Field label="Do" error={errors.endsAt}>{(p) => <input {...p} type="date" value={f.endsAt} onChange={(e) => set({ endsAt: e.target.value })} />}</Field>
      </div>
      <Field label="Warunki" error={errors.terms}>{(p) => <textarea {...p} rows={2} value={f.terms} onChange={(e) => set({ terms: e.target.value })} />}</Field>
      <h4>Przeglądy gwarancyjne</h4>
      {plan.map((x, row) => { const n = filled.indexOf(x); const err = (k: string) => (n < 0 ? undefined : errors[`inspections.${n}.${k}`]); return (
        <div key={x.key} className="plan-row" role="group" aria-label={`Przegląd ${row + 1}`}>
          <Field label="Nazwa przeglądu" error={err('name')}>{(p) => <input {...p} value={x.name} onChange={(e) => upd(x.key, { name: e.target.value })} />}</Field>
          <Field label="Termin" error={err('dueDate')}>{(p) => <input {...p} type="date" value={x.dueDate} onChange={(e) => upd(x.key, { dueDate: e.target.value })} />}</Field>
          <Field label="Przebieg (km)" error={err('dueMileage')}>{(p) => <input {...p} inputMode="numeric" value={x.km} onChange={(e) => upd(x.key, { km: e.target.value })} />}</Field>
        </div>
      ); })}
      <button type="button" className="button" onClick={() => setPlan((l) => [...l, { key: ++planKey, name: '', dueDate: '', km: '' }])}><Icon name="plus" />Dodaj przegląd</button>
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : 'Zapisz gwarancję'}</button><button type="button" className="button" onClick={onClose}>Anuluj</button></div>
    </form>
  );
}
