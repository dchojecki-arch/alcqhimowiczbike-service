import { useEffect, useState } from 'react';
import { BRAND } from '../domain/brand';
import { loadManifest } from '../engine/modelLoaderLite';
import { schematicSchema, type ModelManifest, type Schematic as Data } from '../engine/manifest';
import { requireRegistryEntry } from '../domain/registry';
import { needsAction, STATUS_STYLES } from '../domain/status';
import { useQuery } from '../data/query';
import { ServiceError } from '../backend/errors';
import { useExplorer, useExplorerStore } from '../state/explorerStore';
import { useExplorerData } from './context';
import { EmptyNote, QueryView } from './primitives';

/** Schemat boczny. Zastępuje scenę 3D, gdy przeglądarka nie obsługuje WebGL albo użytkownik woli prostszy widok. */
export function Schematic({ manifestUrl, leavesOf, resolvePick, onManifest }: { manifestUrl: string | null; leavesOf: (id: string) => string[]; resolvePick: (id: string) => string; onManifest?: (m: ModelManifest) => void }) {
  const query = useQuery(manifestUrl && `schematic/${manifestUrl}`, async (): Promise<Data | null> => {
    const m = await loadManifest(manifestUrl!);
    onManifest?.(m);
    if (!m.schematic) return null;
    const r = await fetch(new URL(m.schematic, new URL(manifestUrl!, document.baseURI)));
    const parsed = r.ok ? schematicSchema.safeParse(await r.json().catch(() => null)) : null;
    if (!parsed?.success) throw new ServiceError('UNAVAILABLE', 'Nie udało się wczytać schematu. Listę części możesz nadal przeglądać.');
    return parsed.data;
  });
  if (!manifestUrl) return <div className="stage-note"><EmptyNote title="Brak schematu">Wybierz część z listy.</EmptyNote></div>;
  return <QueryView query={query}>{(d) => (d ? <Drawing data={d} leavesOf={leavesOf} resolvePick={resolvePick} /> : <div className="stage-note"><EmptyNote title="Brak schematu">Wybierz część z listy.</EmptyNote></div>)}</QueryView>;
}

function Drawing({ data, leavesOf, resolvePick }: { data: Data; leavesOf: (id: string) => string[]; resolvePick: (id: string) => string }) {
  const store = useExplorerStore();
  const selectedId = useExplorer((s) => s.selectedId);
  const hoveredId = useExplorer((s) => s.hoveredId);
  const mode = useExplorer((s) => s.mode);
  const { components, statusOf } = useExplorerData();
  const [zoom, setZoom] = useState(1);
  const nonce = useExplorer((s) => s.camera);
  useEffect(() => {
    const c = store.getState().camera.command;
    if (c.type === 'zoom') setZoom((z) => Math.min(4, Math.max(1, z / c.factor))); else if (c.type === 'view') setZoom(1);
  }, [nonce, store]);
  const [x, , w, h] = data.viewBox;
  const selected = new Set(selectedId ? leavesOf(selectedId) : []);
  const hovered = new Set(hoveredId ? leavesOf(hoveredId) : []);
  const y = (v: number) => h - v;
  // Powiększenie kadruje wybraną część.
  let cx = x + w / 2, cy = h / 2;
  if (zoom > 1 && selected.size) {
    const pts = data.shapes.filter((s) => selected.has(s.componentId)).flatMap((s) => (s.shape.t === 'ring' ? [s.shape.c] : s.shape.p));
    if (pts.length) { cx = pts.reduce((a, p) => a + p[0], 0) / pts.length; cy = y(pts.reduce((a, p) => a + p[1], 0) / pts.length); }
  }
  return (
    <svg className="schematic" viewBox={`${cx - w / zoom / 2} ${cy - h / zoom / 2} ${w / zoom} ${h / zoom}`} role="group" aria-label="Schemat roweru, widok z boku. Części możesz też wybrać z listy.">
      {data.shapes.map((s, i) => {
        const id = s.componentId;
        if (!components.has(id) && requireRegistryEntry(id).optional) return null;
        const status = statusOf(id);
        const on = selected.has(id);
        const tint = on ? (status === 'UNKNOWN' ? BRAND.accent : STATUS_STYLES[status].color) : hovered.has(id) ? BRAND.accent : (mode === 'service' ? !['UNKNOWN', 'GOOD'].includes(status) : needsAction(status)) ? STATUS_STYLES[status].color : null;
        const common = {
          'data-shape': id, opacity: mode === 'component' && selected.size && !on ? 0.18 : 1,
          onClick: () => components.has(id) && store.getState().select(resolvePick(id)), onPointerEnter: () => components.has(id) && store.getState().hover(resolvePick(id)), onPointerLeave: () => store.getState().hover(null),
        };
        const stroke = tint ?? '#929699';
        if (s.shape.t === 'ring') return <circle key={i} {...common} cx={s.shape.c[0]} cy={y(s.shape.c[1])} r={s.shape.r} fill="none" stroke={tint ?? '#64686c'} strokeOpacity={tint ? 0.95 : 0.62} strokeWidth={Math.max(s.shape.w, 0.003)} />;
        const pts = s.shape.p.map((p) => `${p[0]},${y(p[1])}`).join(' ');
        if (s.shape.t === 'line') return <polyline key={i} {...common} points={pts} fill="none" stroke={stroke} strokeWidth={s.shape.w} />;
        return <polygon key={i} {...common} points={pts} fill={tint ?? '#4c5054'} fillOpacity={tint ? 0.85 : 0.9} stroke={stroke} strokeWidth={0.0018} strokeLinejoin="round" />;
      })}
    </svg>
  );
}
