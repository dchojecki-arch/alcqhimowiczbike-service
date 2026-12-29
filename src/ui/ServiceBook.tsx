import { useState } from 'react';
import { requireRegistryEntry } from '../domain/registry';
import { useQuery } from '../data/query';
import { useExplorerData } from './context';
import { formatDate, formatKm, formatMoney, plural } from './format';
import { Timeline } from './History';
import { Icon } from './Icon';
import { EmptyNote, Modal, QueryView } from './primitives';

export function ServiceBookModal({ demo, onClose }: { demo: boolean; onClose: () => void }) {
  const { repository, overview, version, saveFile, notify } = useExplorerData();
  const b = overview.bicycle;
  const book = useQuery(`book/${b.id}`, () => repository.getServiceBook(b.id), version);
  const [busy, setBusy] = useState(false);
  async function pdf() {
    if (!book.data) return;
    setBusy(true);
    try { const { buildServiceBookPdf } = await import('./pdf'); await saveFile(`ksiazka-serwisowa-${b.model.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`, await buildServiceBookPdf(book.data, demo)); }
    catch { notify('Nie udało się zapisać książki serwisowej.', 'error'); }
    setBusy(false);
  }
  return (
    <Modal label="Książka serwisowa" className="book" onClose={onClose}>
      <header className="panel-head"><div className="panel-title"><h2>Książka serwisowa</h2><p className="muted">{b.brand} {b.model}, {formatKm(b.mileage)}</p></div><button type="button" className="icon-button" aria-label="Zamknij książkę serwisową" onClick={onClose}><Icon name="close" /></button></header>
      <div className="panel-scroll">
        <QueryView query={book} lines={8}>{(d) => (
          <div className="stack">
            <p>{plural(d.entries.length, 'wpis', 'wpisy', 'wpisów')}, łącznie {formatMoney(d.entries.reduce((s, e) => s + (e.cost ?? 0), 0))}.</p>
            {d.recommendations.length > 0 && <section><h3>Zalecenia</h3>{d.recommendations.map((r) => <div key={r.id} className="rec" data-priority={r.priority}><p>{r.recommendation}</p><small>{[requireRegistryEntry(r.componentId).displayName, r.dueDate && `do ${formatDate(r.dueDate)}`, r.dueMileage !== null && `przy ${formatKm(r.dueMileage)}`].filter(Boolean).join(', ')}</small></div>)}</section>}
            <section><h3>Wszystkie czynności</h3>{d.entries.length ? <Timeline items={d.entries} componentId={null} /> : <EmptyNote title="Brak wpisów">Pierwsza usługa pojawi się tutaj.</EmptyNote>}</section>
          </div>
        )}</QueryView>
      </div>
      <footer className="panel-actions"><button type="button" className="button button-primary" disabled={busy || !book.data} onClick={() => void pdf()}><Icon name="download" />{busy ? 'Tworzenie PDF' : 'Pobierz PDF'}</button></footer>
    </Modal>
  );
}
