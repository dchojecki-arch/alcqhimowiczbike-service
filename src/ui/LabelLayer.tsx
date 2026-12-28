import { memo, type RefObject } from 'react';
import { requireRegistryEntry } from '../domain/registry';
import { needsAction, STATUS_STYLES } from '../domain/status';
import { useExplorer, useExplorerStore } from '../state/explorerStore';
import { useExplorerData } from './context';
import { Icon } from './Icon';

/** Opisy nad sceną 3D. Położenie ustawia LabelProjector w pętli renderowania. */
export const LabelLayer = memo(function LabelLayer({ layer, ids, hotspots, columns }: { layer: RefObject<HTMLDivElement | null>; ids: string[]; hotspots: string[]; columns: boolean }) {
  const store = useExplorerStore();
  const selectedId = useExplorer((s) => s.selectedId);
  const mode = useExplorer((s) => s.mode);
  const { statusOf } = useExplorerData();
  const pick = (id: string) => store.getState().select(id);
  return (
    <div className="labels" ref={layer}>
      {columns && <svg aria-hidden="true">{ids.map((id) => <line key={id} data-line={id} opacity="0" style={{ stroke: mode === 'service' ? STATUS_STYLES[statusOf(id)].color : undefined }} />)}</svg>}
      {ids.map((id) => {
        const s = statusOf(id), st = STATUS_STYLES[s];
        const flagged = mode === 'service' || needsAction(s);
        const name = requireRegistryEntry(id).displayName;
        return (
          <button key={id} type="button" data-anchor={id} className={columns ? 'label' : 'dot'} data-selected={selectedId === id || undefined} style={{ visibility: 'hidden', '--status': flagged ? st.color : 'var(--accent)' } as React.CSSProperties} onClick={() => pick(id)} aria-label={`${name}${flagged ? `, ${st.label.toLowerCase()}` : ''}`}>
            {flagged && <Icon name={st.glyph} size={12} />}{columns && <span>{name}{mode === 'service' && <small>{st.label}</small>}</span>}
          </button>
        );
      })}
      {hotspots.map((id) => <button key={`h-${id}`} type="button" data-anchor={id} data-marker="" className="hotspot" data-selected={selectedId === id || undefined} style={{ visibility: 'hidden' }} onClick={() => pick(id)} aria-label={`${requireRegistryEntry(id).displayName}, punkt na modelu`} title={requireRegistryEntry(id).displayName} />)}
    </div>
  );
});
