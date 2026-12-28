import { useState } from 'react';
import { SERVICE_TYPE_LABELS, type CorrectEntryInput, type HistoryItem } from '../domain/entities';
import { requireRegistryEntry } from '../domain/registry';
import { DIAGNOSIS_STATUSES, STATUS_STYLES } from '../domain/status';
import { toServiceError, useQuery } from '../data/query';
import { useExplorerData } from './context';
import { formatDate, formatKm, formatMoney, parseMoney } from './format';
import { Icon } from './Icon';
import { Gallery } from './Photos';
import { EmptyNote, Field, QueryView, StatusBadge } from './primitives';

export function HistoryTab({ componentId }: { componentId: string }) {
  const { repository, overview, version, can } = useExplorerData();
  const id = overview.bicycle.id;
  const query = useQuery(`history/${id}/${componentId}`, () => repository.getComponentHistory(id, componentId), version);
  return <QueryView query={query}>{(items) => items.length ? <Timeline items={items} componentId={componentId} /> : <EmptyNote title="Brak historii">{can('entry:create') ? 'Dodaj pierwszy wpis serwisowy.' : 'Serwis nie zapisał jeszcze żadnej czynności przy tej części.'}</EmptyNote>}</QueryView>;
}

export function Timeline({ items, componentId }: { items: HistoryItem[]; componentId: string | null }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ol className="timeline">{items.map((e) => {
      const expanded = open === e.id;
      return (
        <li key={e.id} data-entry={e.id} style={{ '--status': STATUS_STYLES[e.statusAfter].color } as React.CSSProperties}>
          <button type="button" className="timeline-head" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : e.id)}>
            <time dateTime={e.serviceDate}>{formatDate(e.serviceDate)}</time>
            <span className="timeline-title">{SERVICE_TYPE_LABELS[e.serviceType]}{e.componentId !== componentId && <small>{requireRegistryEntry(e.componentId).displayName}</small>}</span>
            <Icon name="down" size={16} />
          </button>
          {!expanded && <p className="timeline-text">{e.description}</p>}
          {expanded && <EntryDetails entry={e} />}
        </li>
      );
    })}</ol>
  );
}

function EntryDetails({ entry: e }: { entry: HistoryItem }) {
  const { can, overview, saveFile, notify } = useExplorerData();
  const [correcting, setCorrecting] = useState(false);
  const [busy, setBusy] = useState(false);
  async function protocol() {
    setBusy(true);
    try { const { buildEntryPdf } = await import('./pdf'); await saveFile(`protokol-${e.serviceDate}.pdf`, await buildEntryPdf(overview, e)); }
    catch { notify('Nie udało się zapisać protokołu PDF.', 'error'); }
    setBusy(false);
  }
  return (
    <div className="entry">
      <p className="entry-text">{e.description}</p>
      <dl className="facts">
        <div><dt>Status</dt><dd className="status-change"><StatusBadge status={e.statusBefore} /><Icon name="next" size={14} /><StatusBadge status={e.statusAfter} /></dd></div>
        <div><dt>Przebieg</dt><dd>{formatKm(e.mileage)}</dd></div>
        <div><dt>Serwisant</dt><dd>{e.technicianName}</dd></div>
        <div><dt>Koszt</dt><dd>{formatMoney(e.cost)}</dd></div>
        <div><dt>Zlecenie</dt><dd>{e.order ? `${e.order.number}, ${e.order.title}` : 'Bez zlecenia'}</dd></div>
        {e.replacedParts.length > 0 && <div><dt>Wymienione części</dt><dd>{e.replacedParts.map((p, i) => <span key={i} className="block">{[p.name, p.manufacturer, p.model].filter(Boolean).join(', ')}{p.catalogNumber ? ` (nr ${p.catalogNumber})` : ''}</span>)}</dd></div>}
      </dl>
      {e.photos.length > 0 && <Gallery photos={e.photos} />}
      {e.revision > 1 && (
        <details className="revisions"><summary>Wpis poprawiony. Zobacz wcześniejsze wersje ({e.previousVersions.length})</summary>
          <p>Powód korekty: {e.correctionReason}</p>
          <ul>{e.previousVersions.map((v) => <li key={v.id}><strong>Wersja {v.revision}, {formatDate(v.createdAt)}, {v.technicianName}</strong><span>{formatDate(v.serviceDate)}, {STATUS_STYLES[v.statusAfter].label.toLowerCase()}, {formatKm(v.mileage)}, {formatMoney(v.cost)}</span><span>{v.description}</span></li>)}</ul>
        </details>
      )}
      <div className="row wrap">
        {e.documentUrl && <a className="button" href={e.documentUrl} target="_blank" rel="noreferrer"><Icon name="book" />Dokument PDF</a>}
        <button type="button" className="button" disabled={busy} onClick={() => void protocol()}><Icon name="download" />{busy ? 'Tworzenie PDF' : 'Protokół PDF'}</button>
        {can('entry:correct') && !correcting && <button type="button" className="button" onClick={() => setCorrecting(true)}><Icon name="edit" />Popraw wpis</button>}
      </div>
      {correcting && <CorrectionForm entry={e} onDone={() => setCorrecting(false)} />}
    </div>
  );
}

function CorrectionForm({ entry, onDone }: { entry: HistoryItem; onDone: () => void }) {
  const { repository, refresh, notify } = useExplorerData();
  const [v, setV] = useState({ serviceDate: entry.serviceDate, description: entry.description, mileage: String(entry.mileage), cost: entry.cost === null ? '' : (entry.cost / 100).toFixed(2).replace('.', ','), statusAfter: entry.statusAfter, reason: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }));
  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const cost = parseMoney(v.cost);
    if (cost === undefined) return setErrors({ 'changes.cost': 'Podaj kwotę, na przykład 120,50' });
    setBusy(true);
    try {
      await repository.correctServiceEntry({ entryId: entry.id, reason: v.reason, changes: { serviceDate: v.serviceDate, description: v.description, mileage: Number(v.mileage), cost, statusAfter: v.statusAfter as CorrectEntryInput['changes']['statusAfter'] } });
      notify('Korekta zapisana. Poprzednia wersja została w historii.');
      onDone();
      refresh();
    } catch (e) { const s = toServiceError(e); setErrors({ ...s.fields, form: s.message }); setBusy(false); }
  }
  const err = (k: string) => errors[`changes.${k}`] ?? errors[k];
  return (
    <form className="form correction" onSubmit={(e) => void submit(e)} noValidate>
      <p className="hint">Obecna wersja nie zniknie. Klient zobaczy, że wpis poprawiono.</p>
      <Field label="Powód korekty" error={err('reason')}>{(p) => <input {...p} value={v.reason} onChange={set('reason')} />}</Field>
      <div className="grid-2">
        <Field label="Data usługi" error={err('serviceDate')}>{(p) => <input {...p} type="date" value={v.serviceDate} onChange={set('serviceDate')} />}</Field>
        <Field label="Przebieg (km)" error={err('mileage')}>{(p) => <input {...p} inputMode="numeric" value={v.mileage} onChange={set('mileage')} />}</Field>
        <Field label="Status po usłudze" error={err('statusAfter')}>{(p) => <select {...p} value={v.statusAfter} onChange={set('statusAfter')}>{DIAGNOSIS_STATUSES.map((s) => <option key={s} value={s}>{STATUS_STYLES[s].diagnosis}</option>)}</select>}</Field>
        <Field label="Koszt (zł)" error={err('cost')}>{(p) => <input {...p} inputMode="decimal" value={v.cost} onChange={set('cost')} />}</Field>
      </div>
      <Field label="Opis" error={err('description')}>{(p) => <textarea {...p} rows={3} value={v.description} onChange={set('description')} />}</Field>
      {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
      <div className="row"><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Zapisywanie' : 'Zapisz korektę'}</button><button type="button" className="button" onClick={onDone}>Anuluj</button></div>
    </form>
  );
}
