import { useState } from 'react';
import { useQuery } from '../../data/query';
import { ESTIMATE_STATUS_LABELS, findChoice, stepItems, type ShopSettings } from '../../domain/shop';
import type { AppointmentView } from '../../domain/workshop';
import { formatMoney, formatPrice, parseMoney } from '../../ui/format';
import { Icon } from '../../ui/Icon';
import { Field } from '../../ui/primitives';
import { useApp, useSave } from '../context';
import { ServiceSelect } from './ServiceSelect';

interface Row { key: number; id: string | null; text: string; price: string }
let rowKey = 0;
const amount = (v: number | null) => (v === null ? '' : (v / 100).toFixed(2).replace(/\.00$/, '').replace('.', ','));
const row = (text: string, price: number | null, id: string | null = null): Row => ({ key: ++rowKey, id, text, price: amount(price) });


/** Kroki serwisowe wizyty. Kroki z ceną od razu składają się na kosztorys. */
export function VisitPlan({ visit: a, onChange, onEditing }: { visit: AppointmentView; onChange: (a: AppointmentView) => void; onEditing: (editing: boolean) => void }) {
  const { repository, open, demo, saveFile, notify } = useApp();
  const { busy, errors, save } = useSave();
  const settings = useQuery('settings', () => repository.getSettings());
  const [editing, setEditing] = useState(false);
  const steps = a.steps ?? [], items = stepItems(steps), total = items.reduce((s, i) => s + i.unitPrice, 0);
  const edit = (on: boolean) => { setEditing(on); onEditing(on); };
  const createEstimate = () => void save(() => repository.saveVisitPlan({ id: a.id, steps, estimate: true }), 'Kosztorys utworzony jako szkic.').then((r) => { if (r) onChange(r); });
  async function pdf() {
    try {
      const { buildVisitEstimatePdf } = await import('../../ui/pdf');
      await saveFile(`kosztorys-${a.day}.pdf`, await buildVisitEstimatePdf(a, items, settings.data!.info, demo));
    } catch { notify('Nie udało się utworzyć pliku PDF. Spróbuj ponownie.', 'error'); }
  }
  if (editing) return <PlanForm visit={a} settings={settings.data} onClose={() => edit(false)} onSaved={(v) => { onChange(v); edit(false); }} />;
  return (
    <section className="stack-tight" aria-label="Kroki i kosztorys">
      {a.staffNote && <div className="note"><p className="note-title">Notatka dla serwisanta</p><p className="prewrap">{a.staffNote}</p></div>}
      <h3>Kroki i kosztorys</h3>
      {steps.length ? <ul className="items">{steps.map((s) => <li key={s.id}><div><p className="item-name">{s.text}</p></div><p className="item-price">{s.price === null ? <small>Bez ceny</small> : formatMoney(s.price)}</p></li>)}</ul> : <p className="muted">Dodaj usługi z cennika albo wpisz własne kroki. Kosztorys policzy się sam.</p>}
      {items.length > 0 && <p className="total"><span>Razem</span><strong>{formatMoney(total)}</strong></p>}
      {a.estimate && <p className="hint">Kosztorys {a.estimate.number}: {ESTIMATE_STATUS_LABELS[a.estimate.status].toLowerCase()}.{a.estimate.status !== 'DRAFT' && ' Zmiana kroków już go nie zmieni.'}</p>}
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="row wrap">
        {a.status !== 'CANCELLED' && <button type="button" className="button" onClick={() => edit(true)}><Icon name="edit" />{steps.length ? 'Edytuj kroki i notatkę' : 'Dodaj kroki i notatkę'}</button>}
        {items.length > 0 && <button type="button" className="button" disabled={!settings.data} onClick={() => void pdf()}><Icon name="download" />Kosztorys PDF</button>}
        {a.bicycleId && a.estimate && <button type="button" className="button" onClick={() => open('estimates', { bicycleId: a.bicycleId! })}><Icon name="bill" />Otwórz kosztorys</button>}
        {a.bicycleId && !a.estimate && items.length > 0 && a.status !== 'CANCELLED' && <button type="button" className="button" disabled={busy} onClick={createEstimate}><Icon name="bill" />Kosztorys dla klienta</button>}
      </div>
    </section>
  );
}

function PlanForm({ visit: a, settings, onClose, onSaved }: { visit: AppointmentView; settings: ShopSettings | null; onClose: () => void; onSaved: (a: AppointmentView) => void }) {
  const { repository } = useApp();
  const { busy, errors, setErrors, save } = useSave();
  const [rows, setRows] = useState<Row[]>(() => (a.steps?.length ? a.steps.map((s) => row(s.text, s.price, s.id)) : [row(a.service, (settings && findChoice(settings, a.service)?.price) ?? null)]));
  const [staffNote, setStaffNote] = useState(a.staffNote ?? '');
  /** Przy widełkach serwisant widzi zakres i sam ustala kwotę. */
  const rangeOf = (name: string) => { const c = settings && findChoice(settings, name); return c && c.priceTo !== null ? formatPrice(c) : undefined; };
  const patch = (key: number, p: Partial<Row>) => setRows((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const total = rows.reduce((s, r) => s + (parseMoney(r.price) ?? 0), 0);
  function submit() {
    const wrong = Object.fromEntries(rows.flatMap((r, n) => (parseMoney(r.price) === undefined ? [[`steps.${n}.price`, 'Na przykład 80']] : [])));
    if (Object.keys(wrong).length) return setErrors({ ...wrong, form: 'Popraw zaznaczone pola.' });
    void save(() => repository.saveVisitPlan({ id: a.id, steps: rows.map((r) => ({ id: r.id, text: r.text, price: parseMoney(r.price) ?? null })), staffNote, estimate: false }), 'Kroki, notatka i kosztorys zapisane.').then((v) => { if (v) onSaved(v); });
  }
  return (
    <form className="form" noValidate aria-label="Kroki i kosztorys" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h3>Kroki i kosztorys</h3>
      <ServiceSelect settings={settings} label="Dodaj usługę z cennika" value="" onChange={(name) => { const c = settings && findChoice(settings, name); if (c) setRows((l) => [...l, row(c.name, c.price)]); }} />
      {rows.length > 0 && <ol className="visit-steps">{rows.map((r, n) => <li key={r.key}>
        <Field label={`Krok ${n + 1}`} error={errors[`steps.${n}.text`]}>{(p) => <textarea {...p} rows={1} value={r.text} onChange={(e) => patch(r.key, { text: e.target.value.replace(/\n/g, ' ') })} />}</Field>
        <Field label="Cena (zł)" error={errors[`steps.${n}.price`]} hint={rangeOf(r.text)}>{(p) => <input {...p} inputMode="decimal" value={r.price} onChange={(e) => patch(r.key, { price: e.target.value })} />}</Field>
        <button type="button" className="icon-button" aria-label={`Usuń krok ${n + 1}`} onClick={() => setRows((l) => l.filter((x) => x.key !== r.key))}><Icon name="close" size={16} /></button>
      </li>)}</ol>}
      <div><button type="button" className="button" onClick={() => setRows((l) => [...l, row('', null)])}><Icon name="plus" />Własny krok</button></div>
      <p className="hint">Krok bez ceny zostaje na liście prac, ale nie wchodzi do kosztorysu.</p>
      <Field label="Notatka dla serwisanta" error={errors.staffNote} hint="Co jest do zrobienia. Klient jej nie zobaczy i nie ma jej w kosztorysie.">{(p) => <textarea {...p} rows={3} value={staffNote} onChange={(e) => setStaffNote(e.target.value)} />}</Field>
      <p className="total"><span>Razem</span><strong>{total ? formatMoney(total) : '0,00 zł'}</strong></p>
      {(errors.form || errors.steps) && <p className="field-error" role="alert">{errors.steps ?? errors.form}</p>}
      <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : 'Zapisz kroki'}</button><button type="button" className="button" onClick={onClose}>Wróć</button></div>
    </form>
  );
}
