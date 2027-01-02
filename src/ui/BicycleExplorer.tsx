import gsap from 'gsap';
import { Component, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ServiceError } from '../backend/errors';
import type { BikeRepository } from '../data/repository';
import { useQuery } from '../data/query';
import type { BicycleOverview, ComponentSummary, Session } from '../domain/entities';
import { COMPONENT_REGISTRY, isAssembly, leafIds, parentAssembly, requireRegistryEntry } from '../domain/registry';
import { needsAction, STATUS_STYLES } from '../domain/status';
import type { Insets } from '../engine/cameraTypes';
import type { ModelManifest } from '../engine/manifest';
import type { BikeModel } from '../engine/modelLoader';
import { initialTier, probeWebGL } from '../engine/quality';
import type { SceneData } from '../engine/sceneTypes';
import { createExplorerStore, ExplorerContext, useExplorer, useExplorerStore } from '../state/explorerStore';
import { BikePanel } from './BikePanel';
import { BottomSheet, type SheetSize } from './BottomSheet';
import { ComponentPanel } from './ComponentPanel';
import { ExplorerDataContext, useExplorerData, type ExplorerData, type Notify, type SaveFile } from './context';
import { Dock, ViewSettings, ZoomControls } from './Dock';
import { useMediaQuery, useReducedMotion } from './hooks';
import { Icon } from './Icon';
import { LabelLayer } from './LabelLayer';
import { PartsList } from './PartsList';
import { EmptyNote, ErrorNote, Skeleton } from './primitives';
import { Schematic } from './Schematic';
import { ServiceBookModal } from './ServiceBook';
import './styles.css';

// Three.js i cały silnik pobieramy dopiero wtedy, gdy widok 3D jest potrzebny.
const BicycleCanvas = lazy(() => import('../engine/BicycleCanvas'));

export interface BicycleExplorerProps {
  repository: BikeRepository;
  session: Session;
  bicycleId: string;
  /** Zapisuje plik u użytkownika. Domyślnie zwykłe pobieranie w przeglądarce. */
  saveFile?: SaveFile;
  /** Oznacza dokumenty i interfejs jako demonstracyjne. */
  demo?: boolean;
  /** Część zaznaczona na starcie, na przykład z kosztorysu. */
  initialComponentId?: string;
  /** Otwiera ofertę modelu „Twój rower w 3D”. Bez niej panel roweru nie pokazuje przycisku. */
  onOrderModel?: () => void;
  /** Wywoływane po każdym zapisie w eksploratorze. */
  onChange?: () => void;
}

export const downloadFile: SaveFile = async (name, blob) => {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

/** Kompletny eksplorator jednego roweru. Panel klienta i serwisanta różnią się wyłącznie uprawnieniami z sesji. */
export function BicycleExplorer(props: BicycleExplorerProps) {
  const { repository, session, bicycleId, onChange } = props;
  const [version, setVersion] = useState(0);
  const bikes = useQuery(`bikes/${session.user.id}`, () => repository.listBicycles(), version);
  const parts = useQuery(`parts/${session.user.id}/${bicycleId}`, () => repository.getBicycleComponents(bicycleId), version);
  const overview = bikes.data?.find((b) => b.bicycle.id === bicycleId);
  const refresh = useCallback(() => { setVersion((v) => v + 1); onChange?.(); }, [onChange]);
  const failed = [bikes, parts].find((q) => q.state === 'error' && q.data === null);

  if (failed?.error) return <div className="explorer-message"><ErrorNote error={failed.error} onRetry={() => { bikes.retry(); parts.retry(); }} /></div>;
  if (!bikes.data || !parts.data) return <div className="explorer-message"><Skeleton lines={5} /></div>;
  if (!overview) return <div className="explorer-message"><ErrorNote error={new ServiceError('NOT_FOUND', 'Nie znaleziono tego roweru.')} /></div>;
  return <Loaded key={`${session.user.id}/${bicycleId}`} {...props} overview={overview} parts={parts.data} version={version} refresh={refresh} />;
}

function Loaded({ repository, session, overview, parts, version, refresh, saveFile = downloadFile, demo = false, initialComponentId, onOrderModel }: BicycleExplorerProps & { overview: BicycleOverview; parts: ComponentSummary[]; version: number; refresh: () => void }) {
  const [webgl] = useState(probeWebGL);
  const [store] = useState(() => {
    const hints = navigator as Navigator & { deviceMemory?: number };
    const created = createExplorerStore({ renderer: webgl.ok ? '3d' : '2d', tier: initialTier({ cores: hints.hardwareConcurrency || 4, memory: hints.deviceMemory ?? null, coarsePointer: matchMedia('(pointer: coarse)').matches, renderer: webgl.renderer }) });
    if (initialComponentId && parts.some((p) => p.component.componentRegistryId === initialComponentId)) created.getState().select(initialComponentId);
    return created;
  });
  const [manifest, setManifest] = useState<ModelManifest | null>(null);
  const [model, setModel] = useState<BikeModel | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error'; n: number } | null>(null);
  const notify = useCallback<Notify>((text, tone = 'info') => setToast((t) => ({ text, tone, n: (t?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.tone === 'error' ? 9000 : 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const data = useMemo((): ExplorerData => {
    const components = new Map(parts.map((p) => [p.component.componentRegistryId, p]));
    return {
      repository, session, overview, components, version, refresh, notify, saveFile,
      can: (p) => session.permissions.includes(p),
      statusOf(id) {
        const own = components.get(id)?.effectiveStatus ?? 'UNKNOWN';
        if (own !== 'UNKNOWN') return own;
        // Diagnoza całego zespołu obejmuje części, które nie mają własnego wpisu.
        for (let p = parentAssembly(id); p; p = parentAssembly(p.componentId)) { const s = components.get(p.componentId)?.component.status; if (s && s !== 'UNKNOWN') return s; }
        return 'UNKNOWN';
      },
      binding(id) {
        if (!model && !manifest) return 'unknown';
        const ids = leafIds(id);
        if (model) return ids.some((l) => model.parts.has(l)) ? 'mesh' : ids.some((l) => model.hotspots.has(l)) ? 'hotspot' : 'none';
        return ids.some((l) => manifest!.components[l]?.hotspot) ? 'hotspot' : 'unknown';
      },
      hotspotNote: (id) => (model?.manifest ?? manifest)?.components[id]?.hotspot?.note ?? null,
    };
  }, [repository, session, overview, parts, version, refresh, notify, saveFile, model, manifest]);

  return (
    <ExplorerContext value={store}>
      <ExplorerDataContext value={data}>
        <Layout webgl={webgl.ok} demo={demo} onModel={setModel} onManifest={setManifest} model={model} onOrderModel={onOrderModel} />
        <div className="toast-region" role="status" aria-live="polite">{toast && <div key={toast.n} className="toast glass" data-tone={toast.tone}>{toast.text}<button type="button" className="icon-button" aria-label="Zamknij komunikat" onClick={() => setToast(null)}><Icon name="close" size={16} /></button></div>}</div>
      </ExplorerDataContext>
    </ExplorerContext>
  );
}

type Layout = 'desktop' | 'tablet' | 'phone';

function Layout({ webgl, demo, model, onModel, onManifest, onOrderModel }: { onOrderModel?: () => void; webgl: boolean; demo: boolean; model: BikeModel | null; onModel: (m: BikeModel | null) => void; onManifest: (m: ModelManifest) => void }) {
  const store = useExplorerStore();
  const selectedId = useExplorer((s) => s.selectedId);
  const panel = useExplorer((s) => s.panel);
  const phone = useMediaQuery('(max-width: 719px) and (orientation: portrait), (max-width: 519px)');
  const desktop = useMediaQuery('(min-width: 1180px) and (min-height: 560px)');
  const layout: Layout = phone ? 'phone' : desktop ? 'desktop' : 'tablet';
  const [listOpen, setListOpen] = useState(false);
  const [bikeOpen, setBikeOpen] = useState(false);
  const [sheet, setSheet] = useState<SheetSize>('peek');
  const [sheetTab, setSheetTab] = useState<'bike' | 'parts'>('bike');
  const [sheetPx, setSheetPx] = useState(116);
  const [book, setBook] = useState(false);
  const root = useRef<HTMLElement>(null);
  const side = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => { if (selectedId) { setSheet((s) => (s === 'peek' ? 'half' : s)); setBikeOpen(false); } }, [selectedId]);
  useEffect(() => { if (panel !== 'details') setSheet('full'); }, [panel]);

  const sideVisible = layout === 'desktop' || (layout === 'tablet' && (selectedId !== null || bikeOpen));
  const listVisible = layout === 'desktop' || (layout === 'tablet' && listOpen);

  // Wolny obszar sceny. Kamera kadruje rower między panelami, a nie pod nimi.
  useLayoutEffect(() => {
    const el = root.current!;
    const measure = () => {
      const w = (q: string) => (el.querySelector<HTMLElement>(q)?.offsetWidth ?? 0);
      const h = (q: string) => (el.querySelector<HTMLElement>(q)?.offsetHeight ?? 0);
      const insets: Insets = layout === 'phone'
        ? { top: h('.dock') + 8, right: 0, bottom: sheetPx, left: 0 }
        : { top: 8, right: (sideVisible ? w('.side') + 16 : 0) + w('.zoom') + 20, bottom: h('.dock') + 20, left: layout === 'desktop' ? w('.list') + 16 : 0 };
      const old = store.getState().insets;
      if ((Object.keys(insets) as (keyof Insets)[]).some((k) => Math.abs(old[k] - insets[k]) > 1)) store.getState().set({ insets });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [layout, sideVisible, sheetPx, store]);

  // Wolne miejsce się zmieniło, więc całość kadrujemy od nowa. Wybraną część kadruje samo zaznaczenie.
  const bottomInset = useExplorer((s) => s.insets.bottom), rightInset = useExplorer((s) => s.insets.right);
  useEffect(() => {
    const s = store.getState();
    if (s.selectedId) s.select(s.selectedId, { tab: s.tab }); else s.setView(s.view);
    if (s.panel !== 'details') store.getState().set({ panel: s.panel });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bottomInset, rightInset, layout]);

  useLayoutEffect(() => {
    if (reduced || !side.current) return;
    const t = gsap.fromTo(side.current, { x: layout === 'phone' ? 0 : 18, opacity: 0.25 }, { x: 0, opacity: 1, duration: 0.32, ease: 'power3.out', clearProps: 'transform,opacity' });
    return () => { t.kill(); if (side.current) gsap.set(side.current, { clearProps: 'transform,opacity' }); };
  }, [selectedId, sideVisible, layout, reduced]);

  const openBook = useCallback(() => setBook(true), []);
  const detail = selectedId ? <ComponentPanel componentId={selectedId} /> : <BikePanel onBook={openBook} onModel={onOrderModel} />;

  return (
    <section ref={root} className="explorer" data-layout={layout} data-list={listVisible || undefined} aria-label="Eksplorator roweru"
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && !(e.target as HTMLElement).closest('dialog')) { if (listOpen) setListOpen(false); else if (store.getState().selectedId) store.getState().select(null); else setBikeOpen(false); } }}>
      <Viewport webgl={webgl} layout={layout} model={model} onModel={onModel} onManifest={onManifest} />
      <Dock flat={useExplorer((s) => s.renderer === '2d')} />
      <div className="corner">
        {layout === 'tablet' && <>
          <button type="button" className="icon-button glass" aria-label="Lista części" aria-expanded={listOpen} onClick={() => setListOpen((o) => !o)}><Icon name="list" /></button>
          <button type="button" className="icon-button glass" aria-label="Stan roweru" aria-expanded={bikeOpen} onClick={() => { store.getState().select(null); setBikeOpen((o) => !o); }}><Icon name="wrench" /></button>
        </>}
        <ViewSettings canUse3d={webgl} />
        <ZoomControls />
      </div>
      {layout !== 'phone' && listVisible && <aside className="list glass" aria-label="Części roweru"><PartsList onPick={() => setListOpen(false)} /></aside>}
      {layout !== 'phone' && sideVisible && <aside className="side glass" aria-label="Szczegóły"><div className="side-inner" ref={side}>{layout === 'tablet' && !selectedId && <button type="button" className="icon-button side-close" aria-label="Zamknij panel roweru" onClick={() => setBikeOpen(false)}><Icon name="close" /></button>}{detail}</div></aside>}
      {layout === 'phone' && (
        <BottomSheet size={sheet} onSize={setSheet} onHeight={setSheetPx}>
          <div className="side-inner" ref={side}>
            {!selectedId && <div className="segmented sheet-tabs" role="group" aria-label="Zawartość panelu">
              <button type="button" aria-pressed={sheetTab === 'bike'} onClick={() => { setSheetTab('bike'); setSheet((s) => (s === 'peek' ? 'half' : s)); }}>Stan roweru</button>
              <button type="button" aria-pressed={sheetTab === 'parts'} onClick={() => { setSheetTab('parts'); setSheet('full'); }}>Lista części</button>
            </div>}
            {!selectedId && sheetTab === 'parts' ? <PartsList onPick={() => setSheet('half')} /> : detail}
          </div>
        </BottomSheet>
      )}
      {book && <ServiceBookModal demo={demo} onClose={() => setBook(false)} />}
    </section>
  );
}

/** Błąd silnika 3D nie może zabrać dostępu do historii serwisowej. */
class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function Viewport({ webgl, layout, model, onModel, onManifest }: { webgl: boolean; layout: Layout; model: BikeModel | null; onModel: (m: BikeModel | null) => void; onManifest: (m: ModelManifest) => void }) {
  const store = useExplorerStore();
  const { repository, overview, components, statusOf, notify } = useExplorerData();
  const bikeId = overview.bicycle.id;
  const source = useQuery(`model/${bikeId}`, () => repository.getBicycleModel(bikeId));
  const renderer = useExplorer((s) => s.renderer);
  const mode = useExplorer((s) => s.mode);
  const scope = useExplorer((s) => s.scope);
  const state = useExplorer((s) => s.model);
  const selectedId = useExplorer((s) => s.selectedId);
  const hoveredId = useExplorer((s) => s.hoveredId);
  const [attempt, setAttempt] = useState(0);
  const labels = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const schematicUrl = source.data?.manifestUrl ?? null, ownUrl = source.data?.ownModelUrl ?? null, url = ownUrl ?? schematicUrl;

  const leavesOf = useCallback((id: string) => leafIds(id).filter((l) => components.has(l)), [components]);
  const resolvePick = useCallback((id: string) => { const p = scope === 'group' ? parentAssembly(id) : undefined; return p && components.has(p.componentId) ? p.componentId : id; }, [scope, components]);
  // Scena odświeża się tylko po zmianie statusów, a nie po każdym renderze panelu.
  const scene = useMemo((): SceneData => ({ statusOf, hasPart: (id) => components.has(id), isOptional: (id) => requireRegistryEntry(id).optional, leavesOf, resolvePick }), [statusOf, components, leavesOf, resolvePick]);

  const inModel = (id: string) => model !== null && components.has(id) && (model.parts.has(id) || model.hotspots.has(id));
  const labelIds = !model ? [] : mode === 'technical'
    ? COMPONENT_REGISTRY.filter((r) => !isAssembly(r.componentId) && inModel(r.componentId)).map((r) => r.componentId)
    : mode === 'service' ? COMPONENT_REGISTRY.filter((r) => { const own = components.get(r.componentId)?.component.status; return inModel(r.componentId) && own && (needsAction(own) || own === 'REPLACED'); }).map((r) => r.componentId) : [];
  const hotspots = !model ? [] : [...model.hotspots.keys()].filter((id) => components.has(id) && !labelIds.includes(id));
  const columns = layout !== 'phone';
  const lost = useCallback(() => { store.getState().set({ renderer: '2d' }); notify('Grafika 3D przestała działać. Pokazujemy schemat.', 'error'); }, [store, notify]);

  const active = hoveredId ?? selectedId;
  const missing = source.data && !url;
  return (
    <div className="stage" tabIndex={0} role="group" data-renderer={renderer} data-model={missing ? 'missing' : state.status}
      aria-label={renderer === '3d' ? 'Model roweru. Strzałki obracają, plus i minus zmieniają zbliżenie, zero przywraca widok. Części wybierzesz także z listy.' : 'Schemat roweru'}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const s = store.getState();
        const act = { ArrowLeft: () => s.orbit(-0.26, 0), ArrowRight: () => s.orbit(0.26, 0), ArrowUp: () => s.orbit(0, -0.18), ArrowDown: () => s.orbit(0, 0.18), '+': () => s.zoom(0.8), '=': () => s.zoom(0.8), '-': () => s.zoom(1.25), '0': () => s.reset(), Home: () => s.reset() }[e.key];
        if (act) { e.preventDefault(); act(); }
      }}>
      {source.state === 'error' && <div className="stage-note"><ErrorNote error={source.error} onRetry={source.retry} /></div>}
      {missing && <div className="stage-note"><EmptyNote title="Ten rower nie ma jeszcze modelu 3D">Wszystkie dane serwisowe są dostępne na liście części.</EmptyNote></div>}
      {url && renderer === '3d' && webgl && (
        <SceneBoundary key={attempt} onError={lost}>
          <Suspense fallback={null}>
            <BicycleCanvas manifestUrl={schematicUrl} ownUrl={ownUrl} attempt={attempt} data={scene} labelLayer={labels} labelColumns={columns} labelVersion={`${mode}/${labelIds.join()}/${labelIds.map(statusOf).join()}`} reducedMotion={reduced} onContextLost={lost} onModel={onModel} />
          </Suspense>
        </SceneBoundary>
      )}
      {url && renderer === '3d' && model && <LabelLayer layer={labels} ids={labelIds} hotspots={hotspots} columns={columns} />}
      {url && renderer === '2d' && <Schematic manifestUrl={schematicUrl} leavesOf={leavesOf} resolvePick={resolvePick} onManifest={onManifest} />}
      {url && renderer === '3d' && (state.status === 'loading' || state.status === 'idle') && <div className="loading glass" role="status"><span>Wczytywanie modelu</span><progress max={1} value={state.status === 'loading' && state.progress > 0 ? state.progress : undefined} /></div>}
      {renderer === '3d' && state.status === 'error' && <div className="stage-note"><div className="note note-error" role="alert"><p className="note-title">Nie udało się wczytać modelu 3D</p><p>{state.message} Historia i dane części są nadal dostępne.</p><div className="row wrap"><button type="button" className="button" onClick={() => setAttempt((a) => a + 1)}>Spróbuj ponownie</button><button type="button" className="button" onClick={() => store.getState().set({ renderer: '2d' })}>Pokaż schemat</button></div></div></div>}
      {renderer === '2d' && !webgl && <p className="stage-caption">Ta przeglądarka nie wyświetla grafiki 3D. Schemat i lista dają dostęp do wszystkich danych.</p>}
      {active && layout === 'desktop' && hoveredId && hoveredId !== selectedId && <p className="hover-name glass" aria-hidden="true">{requireRegistryEntry(active).displayName}<small>{STATUS_STYLES[statusOf(active)].label}</small></p>}
    </div>
  );
}
