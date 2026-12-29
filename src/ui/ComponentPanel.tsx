import { useState } from 'react';
import { ISSUE_KIND_LABELS, type ComponentDetails } from '../domain/entities';
import { CATEGORIES, parentAssembly, requireRegistryEntry } from '../domain/registry';
import { DIAGNOSIS_STATUSES, STATUS_STYLES } from '../domain/status';
import { toServiceError, useQuery } from '../data/query';
import { useExplorer, useExplorerStore, type PanelTab } from '../state/explorerStore';
import { useExplorerData } from './context';
import { ComponentForm } from './ComponentForm';
import { EntryForm } from './EntryForm';
import { formatDate, formatKm } from './format';
import { HistoryTab } from './History';
import { Icon } from './Icon';
import { IssueForm } from './IssueForm';
import { PhotosTab } from './Photos';
import { ErrorNote, Field, QueryView, Skeleton, StatusBadge } from './primitives';

const TABS: [PanelTab, string][] = [['overview', 'Przegląd'], ['history', 'Historia'], ['photos', 'Zdjęcia'], ['specs', 'Dane techniczne']];

export function ComponentPanel({ componentId }: { componentId: string }) {
  const store = useExplorerStore();
  const tab = useExplorer((s) => s.tab);
  const panel = useExplorer((s) => s.panel);
  const { repository, overview, version, can, components, hotspotNote, binding } = useExplorerData();
  const reg = requireRegistryEntry(componentId);
  const bikeId = overview.bicycle.id;
  const details = useQuery(`details/${bikeId}/${componentId}`, () => repository.getComponentDetails(bikeId, componentId), version);
  const status = components.get(componentId)?.effectiveStatus ?? 'UNKNOWN';
  const parent = parentAssembly(componentId);
  const close = () => store.getState().set({ panel: 'details' });
  const bind = binding(componentId);

  return (
    <article className="panel-body" aria-label={reg.displayName}>
      <header className="panel-head">
        <div className="panel-title">
          {parent && components.has(parent.componentId)
            ? <button type="button" className="crumb" onClick={() => store.getState().select(parent.componentId)}><Icon name="back" size={14} />{parent.displayName}</button>
            : <p className="crumb">{CATEGORIES[reg.category]}</p>}
          <h2>{reg.displayName}</h2>
          <StatusBadge status={status} />
        </div>
        <button type="button" className="icon-button" aria-label="Zamknij panel części" onClick={() => store.getState().select(null)}><Icon name="close" /></button>
      </header>

      {panel !== 'details' ? (
        <div className="panel-scroll">
          <h3 className="panel-sub">{panel === 'entry' ? 'Nowy wpis serwisowy' : 'Zgłoszenie problemu'}</h3>
          {panel === 'issue' ? <IssueForm key={componentId} componentId={componentId} onClose={close} />
            : details.data ? <EntryForm key={componentId} entry={reg} status={details.data.component.status} issues={details.data.issues.filter((i) => i.status === 'OPEN')} onClose={close} />
              : details.state === 'error' ? <ErrorNote error={details.error} onRetry={details.retry} /> : <Skeleton />}
        </div>
      ) : (
        <>
          <div className="tabs" role="tablist" aria-label="Informacje o części" onKeyDown={(e) => {
            const i = TABS.findIndex(([t]) => t === tab);
            const n = e.key === 'ArrowRight' ? (i + 1) % TABS.length : e.key === 'ArrowLeft' ? (i + TABS.length - 1) % TABS.length : -1;
            if (n >= 0) { e.preventDefault(); store.getState().set({ tab: TABS[n]![0] }); (e.currentTarget.children[n] as HTMLElement).focus(); }
          }}>
            {TABS.map(([t, label]) => <button key={t} id={`tab-${t}`} type="button" role="tab" aria-selected={tab === t} aria-controls="component-tabpanel" tabIndex={tab === t ? 0 : -1} onClick={() => store.getState().set({ tab: t })}>{label}</button>)}
          </div>
          <div className="panel-scroll" id="component-tabpanel" role="tabpanel" aria-labelledby={`tab-${tab}`} tabIndex={0} key={`${componentId}-${tab}`}>
            {bind === 'hotspot' && tab === 'overview' && <p className="hint binding-note">{hotspotNote(componentId)} Na rowerze pokazuje ją punkt, a nie osobna bryła.</p>}
            {bind === 'none' && tab === 'overview' && <p className="hint binding-note">Model 3D nie pokazuje tej części osobno. Historia i dane są kompletne.</p>}
            {tab === 'overview' && <QueryView query={details} lines={7}>{(d) => <Overview details={d} />}</QueryView>}
            {tab === 'history' && <HistoryTab componentId={componentId} />}
            {tab === 'photos' && <PhotosTab componentId={componentId} />}
            {tab === 'specs' && <QueryView query={details}>{(d) => <Specs key={version} details={d} />}</QueryView>}
          </div>
          <footer className="panel-actions">
            {can('entry:create') && reg.serviceable && <button type="button" className="button button-primary" onClick={() => store.getState().set({ panel: 'entry' })}><Icon name="wrench" />Dodaj wpis serwisowy</button>}
            {can('issue:create') && <button type="button" className={can('entry:create') ? 'button' : 'button button-primary'} onClick={() => store.getState().set({ panel: 'issue' })}><Icon name="flag" />Zgłoś problem</button>}
          </footer>
        </>
      )}
    </article>
  );
}

function Overview({ details: d }: { details: ComponentDetails }) {
  const store = useExplorerStore();
  const { repository, overview, version, can } = useExplorerData();
  const id = d.component.componentRegistryId;
  const reg = requireRegistryEntry(id);
  const bikeId = overview.bicycle.id;
  const photos = useQuery(`photos/${bikeId}/${id}`, () => repository.getComponentPhotos(bikeId, id), version);
  const recs = useQuery(`recs/${bikeId}/${id}`, () => repository.getComponentRecommendations(bikeId, id), version);
  const history = useQuery(`history/${bikeId}/${id}`, () => repository.getComponentHistory(bikeId, id), version);
  const cover = photos.data?.find((p) => p.category === 'AFTER') ?? photos.data?.[0];
  const open = d.issues.filter((i) => i.status === 'OPEN');
  return (
    <div className="stack">
      {cover && <button type="button" className="cover" onClick={() => store.getState().set({ tab: 'photos' })}><img src={cover.thumbnailUrl} alt={cover.description || reg.displayName} loading="lazy" /><span>{photos.data!.length > 1 ? `Zobacz wszystkie zdjęcia (${photos.data!.length})` : 'Zobacz zdjęcie'}</span></button>}
      {open.map((i) => <div key={i.id} className="note note-issue"><p className="note-title">Zgłoszenie: {ISSUE_KIND_LABELS[i.kind].toLowerCase()}</p><p>{i.description}</p><small>{i.reportedByName}, {formatDate(i.createdAt)}</small></div>)}
      <dl className="facts">
        <div><dt>Producent</dt><dd>{d.component.manufacturer ?? 'Brak danych'}</dd></div>
        <div><dt>Model</dt><dd>{d.component.model ?? 'Brak danych'}</dd></div>
        <div><dt>Ostatni serwis</dt><dd>{formatDate(d.lastServiceDate)}</dd></div>
        <div><dt>Ostatnia wymiana</dt><dd>{formatDate(d.lastReplacementDate)}</dd></div>
        <div><dt>Przebieg przy ostatnim wpisie</dt><dd>{formatKm(d.mileageAtLastEntry)}</dd></div>
        <div><dt>Liczba napraw</dt><dd>{d.repairCount}</dd></div>
        <div><dt>Liczba wymian</dt><dd>{d.replacementCount}</dd></div>
        <div><dt>Następna kontrola</dt><dd>{d.nextInspection ? [d.nextInspection.date && formatDate(d.nextInspection.date), d.nextInspection.mileage !== null && formatKm(d.nextInspection.mileage)].filter(Boolean).join(' lub ') : 'Nie ustalono'}</dd></div>
      </dl>
      {d.parts.length > 0 && <section><h3>Części zespołu</h3><ul className="sub-parts">{d.parts.map((p) => <li key={p.component.id}><button type="button" onClick={() => store.getState().select(p.component.componentRegistryId)}><span>{requireRegistryEntry(p.component.componentRegistryId).displayName}</span><StatusBadge status={p.effectiveStatus} compact /></button></li>)}</ul></section>}
      <section><h3>Zalecenia</h3>
        {recs.data?.map((r) => <div key={r.id} className="rec" data-priority={r.priority}><p>{r.recommendation}</p><small>{[r.dueDate && `do ${formatDate(r.dueDate)}`, r.dueMileage !== null && `przy ${formatKm(r.dueMileage)}`].filter(Boolean).join(' lub ')}</small></div>)}
        {reg.care && <p className="care">{reg.care}</p>}
      </section>
      {Boolean(history.data?.length) && <section><h3>Ostatnie czynności</h3><ul className="recent">{history.data!.slice(0, 3).map((h) => <li key={h.id}><time dateTime={h.serviceDate}>{formatDate(h.serviceDate)}</time><span>{h.description}</span></li>)}</ul><button type="button" className="link" onClick={() => store.getState().set({ tab: 'history' })}>Zobacz historię</button></section>}
      {can('status:update') && reg.serviceable && <StatusChange details={d} />}
    </div>
  );
}

function StatusChange({ details: d }: { details: ComponentDetails }) {
  const { repository, overview, refresh, notify } = useExplorerData();
  const current = d.component.status;
  const [status, setStatus] = useState<(typeof DIAGNOSIS_STATUSES)[number]>(current === 'ATTENTION' ? 'GOOD' : 'ATTENTION');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try { await repository.updateComponentStatus({ bicycleId: overview.bicycle.id, componentId: d.component.componentRegistryId, status, reason }); notify('Status zmieniony i zapisany w historii.'); setReason(''); setError({}); refresh(); }
    catch (x) { const s = toServiceError(x); setError({ ...s.fields, form: s.message }); }
    setBusy(false);
  }
  return (
    <details className="status-form"><summary>Zmień status bez usługi</summary>
      <form className="form" noValidate onSubmit={(e) => void submit(e)}>
        <Field label="Nowy status">{(p) => <select {...p} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>{DIAGNOSIS_STATUSES.filter((s) => s !== current).map((s) => <option key={s} value={s}>{STATUS_STYLES[s].diagnosis}</option>)}</select>}</Field>
        <Field label="Powód zmiany" error={error.reason}>{(p) => <input {...p} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        {error.form && !error.reason && <p className="field-error" role="alert">{error.form}</p>}
        <button type="submit" className="button" disabled={busy}>{busy ? 'Zapisywanie' : 'Zmień status'}</button>
      </form>
    </details>
  );
}

function Specs({ details: d }: { details: ComponentDetails }) {
  const c = d.component;
  const reg = requireRegistryEntry(c.componentRegistryId);
  const { can } = useExplorerData();
  const [editing, setEditing] = useState(false);
  const fields = [...new Set([...reg.specFields, ...Object.keys(c.specifications)])];
  if (editing) return <ComponentForm componentId={c.componentRegistryId} component={c} onClose={() => setEditing(false)} />;
  return (
    <div className="stack">
    {can('component:edit') && <button type="button" className="button button-wide" onClick={() => setEditing(true)}><Icon name="edit" />Edytuj dane części</button>}
    <dl className="facts">
      <div><dt>Producent</dt><dd>{c.manufacturer ?? 'Brak danych'}</dd></div>
      <div><dt>Model</dt><dd>{c.model ?? 'Brak danych'}</dd></div>
      <div><dt>Numer katalogowy</dt><dd>{c.catalogNumber ?? 'Brak danych'}</dd></div>
      <div><dt>Numer seryjny</dt><dd>{c.serialNumber ?? 'Brak danych'}</dd></div>
      <div><dt>Data montażu</dt><dd>{formatDate(c.installationDate)}</dd></div>
      <div><dt>Przebieg przy montażu</dt><dd>{formatKm(c.mileageAtInstallation)}</dd></div>
      {fields.map((f) => <div key={f}><dt>{f}</dt><dd>{c.specifications[f] ?? 'Brak danych'}</dd></div>)}
      <div><dt>Odstęp między kontrolami</dt><dd>{reg.serviceInterval ? [`${reg.serviceInterval.months} mies.`, reg.serviceInterval.km && formatKm(reg.serviceInterval.km)].filter(Boolean).join(' lub ') : 'Nie ustalono'}</dd></div>
      <div><dt>Identyfikator części</dt><dd><code>{reg.componentId}</code></dd></div>
    </dl>
    </div>
  );
}
