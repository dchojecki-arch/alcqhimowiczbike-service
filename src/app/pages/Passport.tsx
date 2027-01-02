import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toServiceError, useQuery } from '../../data/query';
import { BICYCLE_TYPE_LABELS, SERVICE_TYPE_LABELS, type Permission } from '../../domain/entities';
import { requireRegistryEntry } from '../../domain/registry';
import { INSPECTION_STATES, inspectionState, MODEL_DATA_PREFIX, MODEL_MAX_BYTES, type InspectionState, type PassportOrder, type PassportOrderInput, type PassportView, type WarrantyInspection } from '../../domain/shop';
import { formatDate, formatKm, formatMoney, localToday } from '../../ui/format';
import { Icon } from '../../ui/Icon';
import { EmptyNote, Field, Modal, QueryView, StatusBadge } from '../../ui/primitives';
import { useApp, useSave } from '../context';

const partName = (id: string) => requireRegistryEntry(id).displayName;
const TONE: Record<InspectionState, string> = { DONE: 'good', SOON: 'wait', OVERDUE: 'bad', PLANNED: 'muted' };

export function PassportPage() {
  const { repository, overview, version } = useApp();
  const b = overview.bicycle;
  const passport = useQuery(`passport/${b.id}`, () => repository.getPassport(b.id), version);
  return (
    <div className="page"><div className="page-inner">
      <header className="page-head"><div><h2>Paszport roweru</h2><p className="muted">Tożsamość, gwarancja i historia serwisowa w jednym miejscu.</p></div></header>
      <QueryView query={passport} lines={8}>{(p) => (
        <div className="passport">
          <section className="passport-cover">
            <div><p>{BICYCLE_TYPE_LABELS[p.bicycle.type]}</p><h3>{p.bicycle.brand} {p.bicycle.model}</h3></div>
            <dl>{([['Rok', p.bicycle.year ? String(p.bicycle.year) : 'Brak danych'], ['Przebieg', formatKm(p.bicycle.mileage)], ['Numer seryjny', p.bicycle.serialNumber ?? 'Brak danych'], ['Numer ramy', p.bicycle.frameNumber ?? 'Brak danych'], ['Wpisy serwisowe', String(p.entries.length)]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </section>
          <PaidPassport passport={p} />
          <PaidModel />
          <Warranties />
          <section className="card glass"><h3>Stan części</h3>{p.components.length ? <ul className="sub-parts plain">{p.components.map((c) => <li key={c.componentId}><span>{partName(c.componentId)}{(c.manufacturer || c.model) && <small>{[c.manufacturer, c.model].filter(Boolean).join(' ')}</small>}</span><StatusBadge status={c.status} /></li>)}</ul> : <p className="muted">Brak zapisanych danych.</p>}</section>
          <section className="card glass"><h3>Historia serwisowa</h3>{p.entries.length ? <ul className="recent">{p.entries.map((e, i) => <li key={i}><time dateTime={e.date}>{formatDate(e.date)}</time><span><strong>{partName(e.componentId)}</strong><br />{SERVICE_TYPE_LABELS[e.serviceType]}. {e.description} <small>{formatKm(e.mileage)}</small></span></li>)}</ul> : <p className="muted">Brak wpisów.</p>}</section>
        </div>
      )}</QueryView>
    </div></div>
  );
}

type OrderAction = PassportOrderInput['action'];
interface OfferTexts { title: string; about: string; /** Podpowiedź po opłaceniu. */ paid: string; clientWaiting: string; clientOffer: string; staffWaiting: string; staffOffer: string; requested: string; confirm: string; confirmed: string; undo: string; cancelLabel: string }

/** Płatny dodatek do roweru: klient zamawia, płaci w serwisie, a serwis ręcznie potwierdza wpłatę. */
function PaidOffer({ texts: t, price: grosze, order, permission, change, children }: { texts: OfferTexts; price: number; order: PassportOrder | null; permission: Permission; change: (input: PassportOrderInput) => Promise<unknown>; children: ReactNode }) {
  const { overview, can } = useApp();
  const { busy, errors, save } = useSave();
  const [asking, setAsking] = useState<'PAY' | 'CANCEL' | null>(null);
  const { id: bicycleId, brand, model } = overview.bicycle;
  const manage = can('shop:manage'), paid = order?.status === 'PAID', waiting = order?.status === 'REQUESTED';
  const price = formatMoney(grosze).replace(',00', '');
  const act = (action: OrderAction, message: string) => save(() => change({ bicycleId, action }), message).then((r) => { if (r) setAsking(null); });
  return (
    <section className="card glass" aria-label={t.title}>
      <div className="card-head"><h3>{t.title}</h3>{paid ? <span className="tag" data-tone="good">Opłacony {formatDate(order!.paidAt!)}</span> : waiting ? <span className="tag" data-tone="wait">Czeka na wpłatę {price}</span> : <span className="tag">{price}</span>}</div>
      <p>{t.about}</p>
      <p className="hint">{paid ? t.paid : manage ? (waiting ? t.staffWaiting : t.staffOffer) : waiting ? t.clientWaiting : t.clientOffer}</p>
      {errors.form && !asking && <p className="field-error" role="alert">{errors.form}</p>}
      {paid && children}
      <div className="row wrap">
        {!paid && manage && <button type="button" className="button button-primary" onClick={() => setAsking('PAY')}>Potwierdź wpłatę {price}</button>}
        {!order && can(permission) && <button type="button" className="button button-primary" disabled={busy} onClick={() => void act('REQUEST', t.requested)}>Zamów za {price}</button>}
        {(waiting || (paid && manage)) && <button type="button" className="button" onClick={() => setAsking('CANCEL')}>{paid ? 'Cofnij wpłatę' : manage ? 'Anuluj zamówienie' : 'Wycofaj zamówienie'}</button>}
      </div>
      {asking && <Modal label={asking === 'PAY' ? 'Potwierdzenie wpłaty' : t.cancelLabel} className="dialog" onClose={() => setAsking(null)}>
        <div className="form dialog-body">
          <h2>{asking === 'PAY' ? `Wpłata ${price} przyjęta?` : paid ? 'Cofnąć potwierdzenie wpłaty?' : 'Anulować zamówienie?'}</h2>
          <p>{asking === 'PAY' ? `${overview.customerName}, ${brand} ${model}. ${t.confirm}` : paid ? `${t.undo} Zwrot pieniędzy rozliczasz poza aplikacją.` : 'Możesz zamówić ponownie w każdej chwili.'}</p>
          {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
          <div className="row wrap"><button type="button" className="button button-primary" disabled={busy} onClick={() => void (asking === 'PAY' ? act('PAY', t.confirmed) : act('CANCEL', paid ? 'Wpłata cofnięta.' : 'Zamówienie anulowane.'))}>{asking === 'PAY' ? 'Tak, wpłata przyjęta' : paid ? 'Tak, cofnij wpłatę' : 'Tak, anuluj'}</button><button type="button" className="button" onClick={() => setAsking(null)}>Wróć</button></div>
        </div>
      </Modal>}
    </section>
  );
}

const PASSPORT_TEXTS: OfferTexts = {
  title: 'Cyfrowy paszport roweru', cancelLabel: 'Anulowanie paszportu',
  about: 'Dokument PDF z wyciągiem z historii serwisowej, zaakceptowanymi kosztorysami i przeglądami. Przyda się przy sprzedaży roweru.',
  paid: 'Dokument zawiera ceny z kosztorysów, ale nie ma w nim danych właściciela ani numeru do logowania. Zanim go wyślesz, przejrzyj opisy. Po kolejnym serwisie możesz pobrać nową wersję bez dopłaty.',
  clientWaiting: 'Zapłać w serwisie. Gdy potwierdzimy wpłatę, dostaniesz powiadomienie i pobierzesz tu dokument.',
  clientOffer: 'Zapłacisz w serwisie, a do tego czasu możesz wycofać zamówienie. Płacisz raz za rower i pobierasz dokument, ile razy chcesz.',
  staffWaiting: 'Klient zamówił paszport. Po przyjęciu pieniędzy potwierdź wpłatę, a klient od razu pobierze dokument.',
  staffOffer: 'Możesz sprzedać paszport także bez zamówienia w aplikacji. Po przyjęciu pieniędzy potwierdź wpłatę.',
  requested: 'Paszport zamówiony. Zapłać w serwisie.', confirm: 'Klient dostanie powiadomienie i od razu pobierze dokument.', confirmed: 'Wpłata potwierdzona. Klient może pobrać paszport.',
  undo: 'Klient straci dostęp do pobierania dokumentu i dostanie powiadomienie.',
};

/** Zamówienie i pobranie płatnego PDF. Dokument wydaje serwer, dopiero gdy serwis potwierdzi wpłatę. */
function PaidPassport({ passport: p }: { passport: PassportView }) {
  const { repository, overview, saveFile, notify, refresh, demo } = useApp();
  const [making, setMaking] = useState(false);
  const { id: bicycleId, model } = overview.bicycle;
  async function download() {
    setMaking(true);
    try {
      const [{ buildPassportPdf }, doc] = await Promise.all([import('../../ui/pdf'), repository.getPassportDocument(bicycleId)]);
      await saveFile(`paszport-roweru-${model.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`, await buildPassportPdf(doc, demo));
    } catch (e) { const x = toServiceError(e); notify(x.code === 'FORBIDDEN' ? x.message : 'Nie udało się zapisać paszportu.', 'error'); if (x.code === 'FORBIDDEN') refresh(); }
    setMaking(false);
  }
  return (
    <PaidOffer texts={PASSPORT_TEXTS} price={p.price} order={p.order} permission="passport:order" change={(i) => repository.changePassportOrder(i)}>
      <div className="row wrap"><button type="button" className="button button-primary" disabled={making} onClick={() => void download()}><Icon name="download" />{making ? 'Tworzenie PDF' : 'Pobierz paszport PDF'}</button></div>
    </PaidOffer>
  );
}

const MODEL_TEXTS: OfferTexts = {
  title: 'Twój rower w 3D', cancelLabel: 'Anulowanie modelu 3D',
  about: 'Model 3D przygotowany ze zdjęć właśnie tego roweru, z jego kolorami i osprzętem. Zastąpi model poglądowy w zakładce Rower.',
  paid: '', // zależy od tego, czy model jest gotowy
  clientWaiting: 'Zapłać w serwisie. Gdy potwierdzimy wpłatę, zaczniemy przygotowywać model.',
  clientOffer: 'Zapłacisz w serwisie, a do tego czasu możesz wycofać zamówienie. Płacisz raz za rower.',
  staffWaiting: 'Klient zamówił model 3D. Po przyjęciu pieniędzy potwierdź wpłatę.',
  staffOffer: 'Możesz sprzedać model także bez zamówienia w aplikacji. Po przyjęciu pieniędzy potwierdź wpłatę.',
  requested: 'Model 3D zamówiony. Zapłać w serwisie.', confirm: 'Klient dostanie powiadomienie, że przygotowujecie model.', confirmed: 'Wpłata potwierdzona. Możesz przygotować model.',
  undo: 'Klient straci dostęp do modelu i dostanie powiadomienie. Po ponownym potwierdzeniu model trzeba wgrać jeszcze raz.',
};

/** Model powstaje poza aplikacją. Serwis wgrywa gotowy plik, a klient ogląda go w zakładce Rower. */
function PaidModel() {
  const { repository, overview, version, can, intent, open } = useApp();
  const { id } = overview.bicycle;
  const offer = useQuery(`model-offer/${id}`, () => repository.getModelOffer(id), version);
  const box = useRef<HTMLDivElement>(null), loaded = Boolean(offer.data), manage = can('shop:manage');
  useEffect(() => { if (loaded && intent === 'model') box.current?.scrollIntoView({ block: 'center' }); }, [loaded, intent]);
  return (
    <div ref={box}><QueryView query={offer} lines={3}>{({ price, order }) => {
      const ready = Boolean(order?.ready);
      const paid = ready ? (manage ? 'Klient widzi ten model w zakładce Rower. Nowy plik zastąpi obecny.' : 'Model jest w zakładce Rower. Możesz go obracać, przybliżać i klikać części.')
        : manage ? 'Przygotuj model ze zdjęć roweru i wgraj tu plik .glb. Klient dostanie wtedy powiadomienie i zobaczy model w zakładce Rower.' : 'Przygotowujemy model. Damy znać, gdy będzie gotowy.';
      return (
        <PaidOffer texts={{ ...MODEL_TEXTS, paid }} price={price} order={order} permission="model:order" change={(i) => repository.changeModelOrder(i)}>
          {(ready || manage) && <div className="row wrap">
            {ready && <button type="button" className="button button-primary" onClick={() => open('bike')}><Icon name="bike" />Zobacz rower w 3D</button>}
            {manage && <ModelUpload ready={ready} />}
          </div>}
        </PaidOffer>
      );
    }}</QueryView></div>
  );
}

const readFile = (file: File) => new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(file); });

function ModelUpload({ ready }: { ready: boolean }) {
  const { repository, overview } = useApp();
  const { busy, errors, setErrors, save } = useSave();
  const input = useRef<HTMLInputElement>(null);
  async function send(file: File) {
    if (file.size > MODEL_MAX_BYTES) { setErrors({ file: `Model może mieć najwyżej ${MODEL_MAX_BYTES / 1024 / 1024} MB.` }); return; }
    // System rzadko zna typ plików .glb, więc ustawiamy go sami. Zawartość sprawdza serwer.
    await save(async () => repository.uploadModel({ bicycleId: overview.bicycle.id, file: MODEL_DATA_PREFIX + (await readFile(file)).split(',')[1] }), 'Model wgrany. Klient dostał powiadomienie.');
  }
  return (
    <div className="upload model-upload">
      <input ref={input} id="model-input" className="sr-only" type="file" accept=".glb,model/gltf-binary" disabled={busy} aria-describedby={errors.file || errors.form ? 'model-error' : undefined} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void send(f); }} />
      <label htmlFor="model-input" className={ready ? 'button' : 'button button-primary'}><Icon name="plus" />{busy ? 'Wgrywanie modelu' : ready ? 'Wgraj nową wersję' : 'Wgraj model (.glb)'}</label>
      {(errors.file || errors.form) && <p id="model-error" className="field-error" role="alert">{errors.file ?? errors.form}</p>}
    </div>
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
