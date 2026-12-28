import { useEffect, useState } from 'react';
import { PHOTO_CATEGORIES, PHOTO_CATEGORY_LABELS, SERVICE_TYPE_LABELS, type ComponentIssue, type CreateEntryInput, type PhotoCategory } from '../domain/entities';
import type { RegistryEntry } from '../domain/registry';
import { DIAGNOSIS_STATUSES, STATUS_STYLES, type ComponentStatus } from '../domain/status';
import { toServiceError, useQuery } from '../data/query';
import { useExplorerData } from './context';
import { formatDate, formatKm, formatMoney, localToday, parseMoney } from './format';
import { Icon } from './Icon';
import { preparePhoto } from './images';
import { Field, StatusBadge } from './primitives';

type Diagnosis = (typeof DIAGNOSIS_STATUSES)[number];
interface PendingPhoto { key: string; name: string; image: string; thumbnail: string; category: PhotoCategory; description: string }
interface Draft {
  status: Diagnosis | ''; type: CreateEntryInput['serviceType']; date: string; mileage: string; orderId: string; description: string; cost: string; recommendation: string;
  part: { name: string; manufacturer: string; model: string; catalogNumber: string }; issues: string[]; photos: PendingPhoto[];
}
/** Szkice wpisów przeżywają zamknięcie panelu i wybór innej części. */
const drafts = new Map<string, Draft>();
const orNull = (s: string) => s.trim() || null;

export function EntryForm({ entry: reg, status, issues, onClose }: { entry: RegistryEntry; status: ComponentStatus; issues: ComponentIssue[]; onClose: () => void }) {
  const { repository, overview, refresh, notify, version } = useExplorerData();
  const bike = overview.bicycle;
  const key = `${bike.id}/${reg.componentId}`;
  const [d, setD] = useState<Draft>(() => drafts.get(key) ?? {
    status: '', type: 'INSPECTION', date: localToday(), mileage: String(bike.mileage), orderId: '', description: '', cost: '', recommendation: '',
    part: { name: '', manufacturer: '', model: '', catalogNumber: '' }, issues: [], photos: [],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [review, setReview] = useState(false);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Po zapisaniu wpisu zostają już tylko zdjęcia do wysłania, więc ponowienie nie tworzy duplikatu wpisu. */
  const [savedId, setSavedId] = useState<string | null>(null);
  const orders = useQuery(`orders/${bike.id}`, () => repository.listServiceOrders(bike.id), version);
  useEffect(() => { if (!savedId) drafts.set(key, d); }, [d, key, savedId]);

  const patch = (p: Partial<Draft>) => setD((s) => ({ ...s, ...p }));
  const cost = parseMoney(d.cost);

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (!d.status) e.statusAfter = 'Wybierz diagnozę';
    if (d.description.trim().length < 3) e.description = 'Opisz czynność (co najmniej 3 znaki)';
    if (!d.date) e.serviceDate = 'Podaj datę'; else if (d.date > localToday()) e.serviceDate = 'Data nie może być z przyszłości';
    if (!/^\d{1,7}$/.test(d.mileage.trim())) e.mileage = 'Podaj pełne kilometry';
    if (cost === undefined) e.cost = 'Podaj kwotę, na przykład 120,50';
    if (d.type === 'REPLACEMENT' && !d.part.name.trim()) e['replacedParts.0.name'] = 'Podaj zamontowaną część';
    setErrors(e);
    if (Object.keys(e).length) requestAnimationFrame(() => document.querySelector<HTMLElement>('.entry-form [aria-invalid="true"]')?.focus());
    return !Object.keys(e).length;
  }

  async function addPhotos(files: File[]) {
    for (const f of files) {
      try { const p = await preparePhoto(f); setD((s) => ({ ...s, photos: [...s.photos, { ...p, key: crypto.randomUUID(), name: f.name, category: 'AFTER', description: '' }] })); }
      catch (e) { notify(toServiceError(e).message, 'error'); }
    }
  }

  async function save() {
    setBusy(true);
    let id = savedId;
    try {
      if (!id) {
        const saved = await repository.createComponentServiceEntry({
          bicycleId: bike.id, componentId: reg.componentId, serviceOrderId: d.orderId || null, serviceDate: d.date, serviceType: d.type, description: d.description,
          mileage: Number(d.mileage), statusAfter: d.status as Diagnosis, cost: cost ?? null, recommendation: orNull(d.recommendation), resolvedIssueIds: d.issues, approved: true,
          replacedParts: d.type === 'REPLACEMENT' ? [{ name: d.part.name, manufacturer: orNull(d.part.manufacturer), model: orNull(d.part.model), catalogNumber: orNull(d.part.catalogNumber) }] : [],
        });
        id = saved.id;
        setSavedId(id);
        drafts.delete(key);
      }
    } catch (e) {
      const s = toServiceError(e);
      setErrors({ ...s.fields, form: s.message });
      if (Object.keys(s.fields).length) setReview(false);
      setBusy(false);
      return;
    }
    let rest = d.photos;
    try {
      for (const p of d.photos) {
        await repository.uploadComponentPhoto({ bicycleId: bike.id, componentId: reg.componentId, serviceOrderId: d.orderId || null, historyEntryId: id, category: p.category, description: p.description, image: p.image, thumbnail: p.thumbnail });
        rest = rest.filter((x) => x.key !== p.key);
      }
    } catch (e) {
      patch({ photos: rest });
      setErrors({ form: `Wpis jest zapisany, ale zostały zdjęcia do wysłania (${rest.length}). ${toServiceError(e).message}` });
      setBusy(false);
      refresh();
      return;
    }
    notify('Wpis serwisowy zapisany.');
    onClose();
    refresh();
  }

  if (review && d.status) {
    const order = orders.data?.find((o) => o.id === d.orderId);
    return (
      <section className="form entry-form" aria-label="Sprawdź wpis">
        <h3>Sprawdź wpis przed zapisem</h3>
        <dl className="facts">
          <div><dt>Status</dt><dd className="status-change"><StatusBadge status={status} /><Icon name="next" size={14} /><StatusBadge status={d.status} /></dd></div>
          <div><dt>Czynność</dt><dd>{SERVICE_TYPE_LABELS[d.type]}, {formatDate(d.date)}</dd></div>
          <div><dt>Opis</dt><dd>{d.description}</dd></div>
          <div><dt>Przebieg</dt><dd>{formatKm(Number(d.mileage))}</dd></div>
          <div><dt>Zlecenie</dt><dd>{order ? `${order.number}, ${order.title}` : 'Bez zlecenia'}</dd></div>
          {d.type === 'REPLACEMENT' && <div><dt>Zamontowana część</dt><dd>{[d.part.name, d.part.manufacturer, d.part.model].filter((x) => x.trim()).join(', ')}</dd></div>}
          <div><dt>Koszt</dt><dd>{formatMoney(cost ?? null)}</dd></div>
          <div><dt>Zdjęcia</dt><dd>{d.photos.length || 'Brak'}</dd></div>
        </dl>
        {!savedId && <label className="check"><input id="approve-entry" type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} /><span>Zatwierdzam wpis. Po zapisie można go poprawić tylko korektą widoczną w historii.</span></label>}
        {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
        <div className="row wrap">
          <button type="button" className="button button-primary" disabled={busy || (!approved && !savedId)} onClick={() => void save()}>{busy ? 'Zapisywanie' : savedId ? 'Wyślij pozostałe zdjęcia' : 'Zapisz wpis'}</button>
          {savedId ? <button type="button" className="button" disabled={busy} onClick={onClose}>Zakończ bez nich</button> : <button type="button" className="button" disabled={busy} onClick={() => setReview(false)}>Wróć do edycji</button>}
        </div>
      </section>
    );
  }

  return (
    <form className="form entry-form" noValidate onSubmit={(e) => { e.preventDefault(); if (validate()) { setErrors({}); setReview(true); } }}>
      <fieldset className="diagnosis" aria-describedby={errors.statusAfter ? 'diag-e' : undefined}>
        <legend>Diagnoza</legend>
        <div>{DIAGNOSIS_STATUSES.map((s) => (
          <label key={s} style={{ '--status': STATUS_STYLES[s].color } as React.CSSProperties}>
            <input type="radio" name="diagnosis" value={s} checked={d.status === s} aria-invalid={errors.statusAfter ? true : undefined} onChange={() => patch({ status: s, ...(s === 'REPLACED' ? { type: 'REPLACEMENT' as const } : {}) })} />
            <Icon name={STATUS_STYLES[s].glyph} size={15} />{STATUS_STYLES[s].diagnosis}
          </label>
        ))}</div>
        {errors.statusAfter && <p id="diag-e" className="field-error">{errors.statusAfter}</p>}
      </fieldset>
      <div className="grid-2">
        <Field label="Rodzaj czynności" error={errors.serviceType}>{(p) => <select {...p} value={d.type} onChange={(e) => patch({ type: e.target.value as Draft['type'] })}>{(Object.entries(SERVICE_TYPE_LABELS)).filter(([k]) => k !== 'STATUS_CHANGE').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</Field>
        <Field label="Zlecenie" error={errors.serviceOrderId}>{(p) => <select {...p} value={d.orderId} onChange={(e) => patch({ orderId: e.target.value })}><option value="">Bez zlecenia</option>{orders.data?.map((o) => <option key={o.id} value={o.id}>{o.number}, {o.title}</option>)}</select>}</Field>
        <Field label="Data usługi" error={errors.serviceDate}>{(p) => <input {...p} type="date" max={localToday()} value={d.date} onChange={(e) => patch({ date: e.target.value })} />}</Field>
        <Field label="Przebieg (km)" error={errors.mileage}>{(p) => <input {...p} inputMode="numeric" value={d.mileage} onChange={(e) => patch({ mileage: e.target.value })} />}</Field>
      </div>
      <Field label="Opis czynności" error={errors.description}>{(p) => <textarea {...p} rows={3} value={d.description} onChange={(e) => patch({ description: e.target.value })} />}</Field>
      {d.type === 'REPLACEMENT' && (
        <fieldset className="part-fields"><legend>Zamontowana część</legend>
          <Field label="Nazwa" error={errors['replacedParts.0.name'] ?? errors.replacedParts}>{(p) => <input {...p} value={d.part.name} onChange={(e) => patch({ part: { ...d.part, name: e.target.value } })} />}</Field>
          <div className="grid-2">
            <Field label="Producent">{(p) => <input {...p} value={d.part.manufacturer} onChange={(e) => patch({ part: { ...d.part, manufacturer: e.target.value } })} />}</Field>
            <Field label="Model">{(p) => <input {...p} value={d.part.model} onChange={(e) => patch({ part: { ...d.part, model: e.target.value } })} />}</Field>
          </div>
          <Field label="Numer katalogowy">{(p) => <input {...p} value={d.part.catalogNumber} onChange={(e) => patch({ part: { ...d.part, catalogNumber: e.target.value } })} />}</Field>
        </fieldset>
      )}
      <Field label="Koszt (zł)" error={errors.cost} hint="Zostaw puste, jeśli koszt nie jest jeszcze znany.">{(p) => <input {...p} inputMode="decimal" value={d.cost} onChange={(e) => patch({ cost: e.target.value })} />}</Field>
      <Field label="Zalecenie dla klienta" hint="Bez własnego tekstu system ustawi termin według rodzaju części.">{(p) => <textarea {...p} rows={2} value={d.recommendation} onChange={(e) => patch({ recommendation: e.target.value })} />}</Field>
      {issues.length > 0 && <fieldset className="checks"><legend>Zamknij zgłoszenia klienta</legend>{issues.map((i) => <label key={i.id} className="check"><input type="checkbox" checked={d.issues.includes(i.id)} onChange={(e) => patch({ issues: e.target.checked ? [...d.issues, i.id] : d.issues.filter((x) => x !== i.id) })} /><span>{i.description}</span></label>)}</fieldset>}
      <fieldset className="upload"><legend>Zdjęcia</legend>
        {d.photos.length > 0 && <ul className="pending">{d.photos.map((p) => {
          const upd = (c: Partial<PendingPhoto>) => patch({ photos: d.photos.map((x) => (x.key === p.key ? { ...x, ...c } : x)) });
          return <li key={p.key}><img src={p.thumbnail} alt={p.name} /><div><select aria-label={`Rodzaj zdjęcia ${p.name}`} value={p.category} onChange={(e) => upd({ category: e.target.value as PhotoCategory })}>{PHOTO_CATEGORIES.map((c) => <option key={c} value={c}>{PHOTO_CATEGORY_LABELS[c]}</option>)}</select><input aria-label={`Opis zdjęcia ${p.name}`} placeholder="Opis" value={p.description} maxLength={500} onChange={(e) => upd({ description: e.target.value })} /></div><button type="button" className="icon-button" aria-label={`Usuń zdjęcie ${p.name}`} onClick={() => patch({ photos: d.photos.filter((x) => x.key !== p.key) })}><Icon name="close" size={16} /></button></li>;
        })}</ul>}
        <input id="entry-photos" className="sr-only" type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => { void addPhotos([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <label htmlFor="entry-photos" className="button button-wide"><Icon name="camera" />Dodaj zdjęcia</label>
      </fieldset>
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="row"><button type="submit" className="button button-primary">Sprawdź wpis</button><button type="button" className="button" onClick={onClose}>Zamknij</button></div>
    </form>
  );
}
