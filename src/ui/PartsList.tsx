import { useMemo, useState } from 'react';
import { COMPONENT_REGISTRY, GROUPS, type ComponentGroup } from '../domain/registry';
import { needsAction, STATUS_STYLES, statusSeverity, type ComponentStatus } from '../domain/status';
import { useExplorer, useExplorerStore } from '../state/explorerStore';
import { useExplorerData } from './context';
import { AddPart } from './ComponentForm';
import { Icon } from './Icon';
import { StatusBadge } from './primitives';

type Filter = 'all' | 'action' | 'issues';
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l');

/** Lista części. Działa tak samo z modelem 3D, ze schematem i bez grafiki. */
export function PartsList({ onPick }: { onPick?: () => void }) {
  const store = useExplorerStore();
  const selectedId = useExplorer((s) => s.selectedId);
  const { components, can } = useExplorerData();
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());

  const rows = useMemo(() => COMPONENT_REGISTRY.flatMap((r) => { const s = components.get(r.componentId); return s ? [{ r, s }] : []; }), [components]);
  const counts = { all: rows.length, action: rows.filter((x) => needsAction(x.s.component.status)).length, issues: rows.filter((x) => x.s.openIssues).length };
  const q = fold(query.trim());
  const shown = rows.filter(({ r, s }) => (filter === 'all' || (filter === 'action' ? needsAction(s.component.status) : s.openIssues > 0)) && (!q || fold(r.displayName).includes(q) || r.componentId.includes(q)));

  return (
    <div className="parts">
      <div className="search">
        <Icon name="search" size={18} />
        <input type="search" aria-label="Szukaj części" placeholder="Szukaj części" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="chips" role="group" aria-label="Filtr stanu">
        {([['all', 'Wszystkie'], ['action', 'Uwagi'], ['issues', 'Zgłoszenia']] as const).map(([k, label]) => (
          <button key={k} type="button" className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label} <span className="count">{counts[k]}</span></button>
        ))}
      </div>
      <div className="parts-scroll">
        {(Object.keys(GROUPS) as ComponentGroup[]).map((g) => {
          // Część należąca do kilku grup pokazuje się raz, w pierwszej z nich.
          const list = shown.filter(({ r }) => r.groups[0] === g).sort((a, b) => (filter === 'action' ? statusSeverity(b.s.effectiveStatus) - statusSeverity(a.s.effectiveStatus) : 0));
          if (!list.length) return null;
          const open = !closed.has(g) || Boolean(q);
          return (
            <section key={g}>
              <h3><button type="button" aria-expanded={open} onClick={() => setClosed((c) => { const n = new Set(c); if (!n.delete(g)) n.add(g); return n; })}>{GROUPS[g]}<Icon name="down" size={16} /></button></h3>
              {open && <ul>{list.map(({ r, s }) => (
                <li key={r.componentId}>
                  <button type="button" className="part-row" data-component={r.componentId} data-assembly={r.children ? '' : undefined} aria-current={selectedId === r.componentId || undefined}
                    onClick={() => { store.getState().select(r.componentId); onPick?.(); }} onPointerEnter={(e) => { if (e.pointerType === 'mouse') store.getState().hover(r.componentId); }} onPointerLeave={() => store.getState().hover(null)}>
                    <span className="part-name">{r.displayName}</span>
                    {s.openIssues > 0 && <span className="issue-mark" title="Otwarte zgłoszenie"><Icon name="flag" size={14} /><span className="sr-only">Otwarte zgłoszenie</span></span>}
                    <StatusBadge status={s.effectiveStatus} compact />
                  </button>
                </li>
              ))}</ul>}
            </section>
          );
        })}
        {can('component:edit') && <button type="button" className="button button-wide add-part" onClick={() => setAdding(true)}><Icon name="plus" />Dodaj część</button>}
        {!shown.length && <p className="empty-line">{q ? `Brak części pasujących do „${query.trim()}”.` : filter === 'action' ? 'Żadna część nie wymaga działania.' : 'Nie ma otwartych zgłoszeń.'}</p>}
      </div>
      {adding && <AddPart onClose={() => setAdding(false)} />}
    </div>
  );
}

export function Legend() {
  return (
    <dl className="legend">
      {(Object.keys(STATUS_STYLES) as ComponentStatus[]).map((k) => <div key={k}><dt><StatusBadge status={k} /></dt><dd>{STATUS_STYLES[k].description}</dd></div>)}
    </dl>
  );
}
