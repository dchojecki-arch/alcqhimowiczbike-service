import { BICYCLE_TYPE_LABELS } from '../domain/entities';
import { isAssembly, requireRegistryEntry } from '../domain/registry';
import { needsAction, statusSeverity } from '../domain/status';
import { useQuery } from '../data/query';
import { useExplorer, useExplorerStore } from '../state/explorerStore';
import { useExplorerData } from './context';
import { formatDate, formatKm, localToday, plural } from './format';
import { Icon } from './Icon';
import { Legend } from './PartsList';
import { StatusBadge } from './primitives';

/** Stan całego roweru, gdy żadna część nie jest wybrana. */
export function BikePanel({ onBook, onModel }: { onBook: () => void; /** Płatny model tego roweru. Bez niego przycisku nie ma. */ onModel?: () => void }) {
  const store = useExplorerStore();
  const mode = useExplorer((s) => s.mode);
  const { overview, components, repository, version } = useExplorerData();
  const b = overview.bicycle;
  const recs = useQuery(`recs/${b.id}`, () => repository.getComponentRecommendations(b.id, null), version);
  const model = useQuery(onModel ? `model/${b.id}` : null, () => repository.getBicycleModel(b.id));
  const list = [...components.values()].filter((c) => (needsAction(c.component.status)) || (c.openIssues > 0 && !isAssembly(c.component.componentRegistryId)))
    .sort((x, y) => statusSeverity(y.component.status) - statusSeverity(x.component.status));
  const upcoming = recs.data?.filter((r) => r.priority === 'LOW' && r.dueDate).slice(0, 4) ?? [];
  return (
    <article className="panel-body" aria-label="Stan roweru">
      <header className="panel-head"><div className="panel-title"><p className="crumb">{BICYCLE_TYPE_LABELS[b.type]}{b.year ? `, ${b.year}` : ''}</p><h2>{b.brand} {b.model}</h2><p className="muted">{formatKm(b.mileage)}, {overview.customerName}</p></div></header>
      <div className="panel-scroll"><div className="stack">
        <section>
          <h3>{list.length ? `${plural(list.length, 'część wymaga', 'części wymagają', 'części wymaga')} uwagi` : 'Żadna część nie wymaga uwagi'}</h3>
          <ul className="sub-parts attention">{list.map((c) => (
            <li key={c.component.id}><button type="button" onClick={() => store.getState().select(c.component.componentRegistryId)}><span>{requireRegistryEntry(c.component.componentRegistryId).displayName}{c.openIssues > 0 && <small><Icon name="flag" size={12} /> Zgłoszenie klienta</small>}</span><StatusBadge status={c.effectiveStatus} /></button></li>
          ))}</ul>
        </section>
        {upcoming.length > 0 && <section><h3>Najbliższe kontrole</h3><ul className="recent">{upcoming.map((r) => <li key={r.id}><time dateTime={r.dueDate!}>{formatDate(r.dueDate)}</time><span>{requireRegistryEntry(r.componentId).displayName}{r.dueDate! < localToday() && <small className="overdue"> Po terminie</small>}</span></li>)}</ul></section>}
        <details className="legend-box" open={mode === 'service' || undefined}><summary>Co oznaczają statusy</summary><Legend /></details>
      </div></div>
      <footer className="panel-actions"><button type="button" className="button button-wide" onClick={onBook}><Icon name="book" />Książka serwisowa</button>{onModel && model.data && !model.data.ownModelUrl && <button type="button" className="button button-wide" onClick={onModel}><Icon name="bike" />Twój rower w 3D</button>}</footer>
    </article>
  );
}
