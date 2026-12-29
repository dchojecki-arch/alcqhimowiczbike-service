import { useState } from 'react';
import { useQuery } from '../../data/query';
import type { ComponentSummary } from '../../domain/entities';
import { requireRegistryEntry } from '../../domain/registry';
import { ESTIMATE_STATUS_LABELS, estimateTotal, type Estimate, type EstimateItem } from '../../domain/shop';
import { needsAction, STATUS_STYLES } from '../../domain/status';
import { formatDate, formatMoney, localToday, parseMoney } from '../../ui/format';
import { Icon } from '../../ui/Icon';
import { EmptyNote, Field, Modal, QueryView } from '../../ui/primitives';
import { useApp, useSave } from '../context';

const partName = (id: string) => requireRegistryEntry(id).displayName;
const price = (grosze: number) => (grosze === 0 ? '0,00 zł' : formatMoney(grosze));

export function EstimatesPage() {
  const { repository, overview, version, can } = useApp();
  const b = overview.bicycle;
  const write = can('estimate:write');
  const list = useQuery(`estimates/${b.id}`, () => repository.listEstimates(b.id), version);
  const [editing, setEditing] = useState<Estimate | 'new' | null>(null);
  return (
    <div className="page"><div className="page-inner">
      <header className="page-head"><div><h2>Kosztorysy</h2><p className="muted">{b.brand} {b.model}{write ? `, ${overview.customerName}` : ''}</p></div>{write && !editing && <button type="button" className="button button-primary" onClick={() => setEditing('new')}><Icon name="plus" />Nowy kosztorys</button>}</header>
      {editing && <Editor key={editing === 'new' ? 'new' : editing.id} estimate={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <QueryView query={list} lines={6}>{(rows) => rows.length
        ? <div className="page-list">{rows.filter((e) => editing === null || editing === 'new' || e.id !== editing.id).map((e) => <EstimateCard key={e.id} estimate={e} onEdit={() => { setEditing(e); document.querySelector('.page')?.scrollTo({ top: 0 }); }} />)}</div>
        : !editing && <EmptyNote title="Nie ma jeszcze kosztorysów">{write ? 'Po oględzinach wpisz diagnozę i części do wymiany, a klient dostanie wycenę do akceptacji.' : 'Po oględzinach serwis przyśle tu wycenę naprawy. Bez Twojej zgody nic nie wymieniamy.'}</EmptyNote>}
      </QueryView>
    </div></div>
  );
}

function EstimateCard({ estimate: e, onEdit }: { estimate: Estimate; onEdit: () => void }) {
  const { repository, can, open } = useApp();
  const { busy, errors, save } = useSave();
  const [decision, setDecision] = useState<'accept' | 'reject' | null>(null);
  const expired = e.status === 'SENT' && e.validUntil !== null && e.validUntil < localToday();
  const total = estimateTotal(e);
  const parts = [...new Set(e.items.flatMap((i) => i.componentId ?? []))];
  return (
    <article className="card glass estimate" data-status={e.status} aria-label={`Kosztorys ${e.number}`}>
      <header className="card-head"><div><h3>{e.number}</h3><p className="muted">{[e.sentAt ? `Wysłany ${formatDate(e.sentAt)}` : `Utworzony ${formatDate(e.createdAt)}`, e.technicianName, e.validUntil && `ważny do ${formatDate(e.validUntil)}`].filter(Boolean).join(', ')}</p></div><span className="tag" data-tone={{ DRAFT: 'muted', SENT: 'wait', ACCEPTED: 'good', REJECTED: 'bad', COMPLETED: 'good' }[e.status]}>{expired ? 'Stracił ważność' : ESTIMATE_STATUS_LABELS[e.status]}</span></header>
      <section><h4>Wynik oględzin</h4><p className="prewrap">{e.diagnosis}</p></section>
      <ItemsTable items={e.items} />
      <p className="total"><span>Razem do zapłaty</span><strong>{price(total)}</strong></p>
      {e.decisionNote && <p className="note"><span className="note-title">Uwaga klienta</span><span>{e.decisionNote}</span></p>}
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      {can('estimate:decide') && e.status === 'SENT' && <footer className="row wrap">
        {!expired && <button type="button" className="button button-primary" onClick={() => setDecision('accept')}><Icon name="check" />Akceptuję naprawę</button>}
        <button type="button" className="button" onClick={() => setDecision('reject')}>Odrzucam</button>
      </footer>}
      {can('estimate:write') && <footer className="row wrap">
        {e.status === 'DRAFT' && <><button type="button" className="button button-primary" disabled={busy} onClick={() => void save(() => repository.sendEstimate(e.id), 'Kosztorys wysłany do klienta.')}><Icon name="next" />Wyślij do klienta</button><button type="button" className="button" onClick={onEdit}><Icon name="edit" />Edytuj</button></>}
        {(e.status === 'SENT' || e.status === 'REJECTED') && <button type="button" className="button" disabled={busy} onClick={() => void save(() => repository.withdrawEstimate(e.id), 'Kosztorys wrócił do szkiców.')}>{e.status === 'SENT' ? 'Wycofaj i popraw' : 'Popraw i wyślij ponownie'}</button>}
        {e.status === 'ACCEPTED' && <><button type="button" className="button button-primary" disabled={busy} onClick={() => void save(() => repository.completeEstimate(e.id), 'Naprawa zakończona. Klient dostał powiadomienie o odbiorze.')}><Icon name="check" />Zakończ naprawę</button>{parts.map((p) => <button key={p} type="button" className="button" onClick={() => open('bike', { componentId: p })}><Icon name="wrench" />Wpis: {partName(p).toLowerCase()}</button>)}</>}
      </footer>}
      {decision && <Decision estimate={e} accept={decision === 'accept'} onClose={() => setDecision(null)} />}
    </article>
  );
}

function ItemsTable({ items }: { items: EstimateItem[] }) {
  return (
    <ul className="items">{items.map((i, n) => (
      <li key={n}><div><p className="item-name">{i.name}</p><p className="muted">{[i.kind === 'PART' ? 'Część' : 'Robocizna', i.componentId && partName(i.componentId)].filter(Boolean).join(', ')}</p>{i.reason && <p>{i.reason}</p>}</div><p className="item-price">{i.quantity > 1 && <small>{i.quantity} × {price(i.unitPrice)}</small>}{price(i.quantity * i.unitPrice)}</p></li>
    ))}</ul>
  );
}

function Decision({ estimate: e, accept, onClose }: { estimate: Estimate; accept: boolean; onClose: () => void }) {
  const { repository } = useApp();
  const { busy, errors, save } = useSave();
  const [note, setNote] = useState('');
  const title = accept ? 'Akceptacja kosztorysu' : 'Odrzucenie kosztorysu';
  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (await save(() => repository.decideEstimate({ id: e.id, revision: e.revision, accept, note }), accept ? 'Dziękujemy. Serwis dostał Twoją zgodę.' : 'Serwis dostał informację o odrzuceniu.')) onClose();
  }
  return (
    <Modal label={title} className="dialog" onClose={onClose}>
      <form className="form dialog-body" noValidate onSubmit={(ev) => void submit(ev)}>
        <h2>{title}</h2>
        <p>{accept ? <>Zgadzasz się na naprawę według kosztorysu {e.number} za <strong>{price(estimateTotal(e))}</strong>. Serwis zacznie pracę po tej decyzji.</> : `Serwis nie wykona napraw z kosztorysu ${e.number}. Możesz napisać, co zmienić.`}</p>
        <Field label="Uwaga dla serwisu (niewymagana)" error={errors.note}>{(p) => <textarea {...p} rows={3} value={note} onChange={(x) => setNote(x.target.value)} />}</Field>
        {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
        <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Wysyłanie' : accept ? `Akceptuję ${price(estimateTotal(e))}` : 'Odrzucam kosztorys'}</button><button type="button" className="button" onClick={onClose}>Wróć</button></div>
      </form>
    </Modal>
  );
}

interface Line { key: number; componentId: string; kind: EstimateItem['kind']; name: string; reason: string; quantity: string; price: string }
let lineKey = 0;
const blank = (p: Partial<Line> = {}): Line => ({ key: ++lineKey, componentId: '', kind: 'PART', name: '', reason: '', quantity: '1', price: '', ...p });

function Editor({ estimate, onClose }: { estimate: Estimate | null; onClose: () => void }) {
  const { repository, overview, version } = useApp();
  const b = overview.bicycle;
  const parts = useQuery(`parts/${b.id}`, () => repository.getBicycleComponents(b.id), version);
  const { busy, errors, setErrors, save } = useSave();
  /** Szkic zapisany przed nieudaną wysyłką nie może powstać drugi raz. */
  const [savedId, setSavedId] = useState(estimate?.id ?? null);
  const [diagnosis, setDiagnosis] = useState(estimate?.diagnosis ?? '');
  const [validUntil, setValidUntil] = useState(estimate?.validUntil ?? '');
  const [lines, setLines] = useState<Line[]>(() => estimate ? estimate.items.map((i) => blank({ ...i, componentId: i.componentId ?? '', quantity: String(i.quantity), price: (i.unitPrice / 100).toFixed(2).replace('.', ',') })) : [blank()]);
  const patch = (key: number, p: Partial<Line>) => setLines((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const flagged = (parts.data ?? []).filter((c) => needsAction(c.component.status) && !lines.some((l) => l.componentId === c.component.componentRegistryId));
  const total = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (parseMoney(l.price) ?? 0), 0);

  function addFlagged(c: ComponentSummary) {
    const id = c.component.componentRegistryId;
    const line = blank({ componentId: id, name: partName(id), reason: STATUS_STYLES[c.component.status].description });
    setLines((l) => (l.length === 1 && !l[0]!.name && !l[0]!.componentId ? [line] : [...l, line]));
  }
  async function submit(send: boolean) {
    const e: Record<string, string> = {};
    const items = lines.map((l, n): EstimateItem => {
      const unitPrice = parseMoney(l.price);
      if (unitPrice === null || unitPrice === undefined) e[`items.${n}.unitPrice`] = 'Podaj cenę, na przykład 120,50';
      if (!/^[1-9]\d?$/.test(l.quantity.trim())) e[`items.${n}.quantity`] = 'Od 1 do 99';
      return { componentId: l.componentId || null, kind: l.kind, name: l.name, reason: l.reason, quantity: Number(l.quantity), unitPrice: unitPrice ?? 0 };
    });
    if (Object.keys(e).length) return setErrors({ ...e, form: 'Popraw zaznaczone pola.' });
    const ok = await save(async () => {
      const saved = await repository.saveEstimate({ id: savedId, bicycleId: b.id, diagnosis, items, validUntil: validUntil || null });
      setSavedId(saved.id);
      return send ? repository.sendEstimate(saved.id) : saved;
    }, send ? 'Kosztorys wysłany do klienta.' : 'Szkic zapisany.');
    if (ok) onClose();
  }
  return (
    <form className="card glass form estimate-editor" noValidate aria-label="Kosztorys" onSubmit={(e) => { e.preventDefault(); void submit(true); }}>
      <h3>{estimate ? `Kosztorys ${estimate.number}` : 'Nowy kosztorys'}</h3>
      <Field label="Diagnoza po oględzinach" error={errors.diagnosis} hint="Klient zobaczy ten opis nad listą części.">{(p) => <textarea {...p} rows={3} value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />}</Field>
      {flagged.length > 0 && <section><h4>Części z uwagami w historii</h4><div className="row wrap">{flagged.map((c) => <button key={c.component.id} type="button" className="chip chip-tall" onClick={() => addFlagged(c)}><Icon name="plus" size={14} /> {partName(c.component.componentRegistryId)}</button>)}</div></section>}
      <ol className="lines">{lines.map((l, n) => (
        <li key={l.key}><fieldset className="part-fields"><legend>Pozycja {n + 1}</legend>
          <div className="line-grid">
            <Field label="Rodzaj">{(p) => <select {...p} value={l.kind} onChange={(e) => patch(l.key, { kind: e.target.value as Line['kind'] })}><option value="PART">Część</option><option value="LABOUR">Robocizna</option></select>}</Field>
            <Field label="Dotyczy części" error={errors[`items.${n}.componentId`]}>{(p) => <select {...p} value={l.componentId} onChange={(e) => patch(l.key, { componentId: e.target.value, ...(!l.name && e.target.value ? { name: partName(e.target.value) } : {}) })}><option value="">Cały rower</option>{parts.data?.map((c) => <option key={c.component.id} value={c.component.componentRegistryId}>{partName(c.component.componentRegistryId)}</option>)}</select>}</Field>
            <Field label="Nazwa pozycji" error={errors[`items.${n}.name`]}>{(p) => <input {...p} value={l.name} onChange={(e) => patch(l.key, { name: e.target.value })} />}</Field>
            <Field label="Ilość" error={errors[`items.${n}.quantity`]}>{(p) => <input {...p} inputMode="numeric" value={l.quantity} onChange={(e) => patch(l.key, { quantity: e.target.value })} />}</Field>
            <Field label="Cena za sztukę (zł)" error={errors[`items.${n}.unitPrice`]}>{(p) => <input {...p} inputMode="decimal" value={l.price} onChange={(e) => patch(l.key, { price: e.target.value })} />}</Field>
          </div>
          <Field label="Co i dlaczego trzeba wymienić" error={errors[`items.${n}.reason`]}>{(p) => <textarea {...p} rows={2} value={l.reason} onChange={(e) => patch(l.key, { reason: e.target.value })} />}</Field>
          {lines.length > 1 && <button type="button" className="link" onClick={() => setLines((x) => x.filter((y) => y.key !== l.key))}>Usuń pozycję {n + 1}</button>}
        </fieldset></li>
      ))}</ol>
      <button type="button" className="button" onClick={() => setLines((l) => [...l, blank()])}><Icon name="plus" />Dodaj pozycję</button>
      <Field label="Ważny do (niewymagane)" error={errors.validUntil}>{(p) => <input {...p} type="date" min={localToday()} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />}</Field>
      <p className="total"><span>Razem do zapłaty</span><strong>{price(total)}</strong></p>
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="row wrap"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : 'Zapisz i wyślij do klienta'}</button><button type="button" className="button" disabled={busy} onClick={() => void submit(false)}>Zapisz szkic</button><button type="button" className="button" disabled={busy} onClick={onClose}>Zamknij</button></div>
    </form>
  );
}
