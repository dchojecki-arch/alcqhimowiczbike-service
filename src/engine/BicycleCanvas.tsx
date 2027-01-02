import { Canvas, useFrame } from '@react-three/fiber';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { NoToneMapping } from 'three';
import { useExplorer, useExplorerStore } from '../state/explorerStore';
import { BikeView } from './BikeView';
import { CameraRig } from './CameraRig';
import { LabelProjector } from './LabelProjector';
import { LogoBackdrop } from './LogoBackdrop';
import { loadBikeModel, type BikeModel } from './modelLoader';
import { useOcclusionProbe } from './Occlusion';
import { FrameMonitor, lowerTier, QUALITY_PROFILES } from './quality';
import type { SceneData } from './sceneTypes';
import { Stage } from './Stage';

const Effects = lazy(() => import('./Effects'));

export interface BicycleCanvasProps {
  /** Model poglądowy rodzaju roweru. */ manifestUrl: string | null;
  /** Model wykonany dla tego roweru. Ma pierwszeństwo. */ ownUrl?: string | null;
  /** Zmiana wartości ponawia pobranie modelu. */
  attempt: number;
  data: SceneData;
  labelLayer: RefObject<HTMLDivElement | null>;
  labelColumns: boolean;
  labelVersion: string;
  reducedMotion: boolean;
  /** Czas przejazdu kamery w ms (zalecane 500 do 900). */
  cameraDuration?: number;
  /** Logo firmy w tle sceny. */
  logo?: boolean;
  onContextLost(): void;
  onModel?(model: BikeModel | null): void;
}

export default function BicycleCanvas({ manifestUrl, ownUrl = null, attempt, onContextLost, onModel, ...rest }: BicycleCanvasProps) {
  const store = useExplorerStore();
  const quality = useExplorer((s) => (s.quality === 'auto' ? s.tier : s.quality));
  const profile = QUALITY_PROFILES[quality];
  const [model, setModel] = useState<BikeModel | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    let loaded: BikeModel | null = null;
    store.getState().set({ model: { status: 'loading', progress: 0 } });
    loadBikeModel(manifestUrl, ownUrl, abort.signal, (progress) => { if (!abort.signal.aborted) store.getState().set({ model: { status: 'loading', progress } }); })
      .then((m) => { loaded = m; setModel(m); onModel?.(m); store.getState().set({ model: { status: 'ready' } }); })
      .catch((e: unknown) => { if (!abort.signal.aborted) store.getState().set({ model: { status: 'error', message: e instanceof Error ? e.message : 'Nie udało się wczytać modelu.' } }); });
    return () => { abort.abort(); setModel(null); onModel?.(null); loaded?.dispose(); };
  }, [manifestUrl, ownUrl, attempt, store, onModel]);

  return (
    <Canvas
      frameloop="demand" dpr={[1, profile.maxDpr]} camera={{ fov: 32, near: 0.02, far: 40, position: [1.6, 1.2, 3] }}
      gl={{ antialias: !profile.postprocessing, powerPreference: 'high-performance', toneMapping: NoToneMapping }}
      key={profile.postprocessing ? 'post' : 'plain'}
      onCreated={({ gl }) => gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (gl.domElement.isConnected) onContextLost(); })}
      aria-hidden="true"
    >
      <Stage profile={profile} modelKey={model ? ownUrl ?? manifestUrl ?? '' : ''} exploded={useExplorer((s) => s.mode === 'exploded')} />
      {model && <Scene model={model} {...rest} />}
      {profile.postprocessing && <Suspense fallback={null}><Effects ambientOcclusion={profile.ambientOcclusion} /></Suspense>}
      <QualityGuard />
    </Canvas>
  );
}

function Scene({ model, data, labelLayer, labelColumns, labelVersion, reducedMotion, cameraDuration = 750, logo = true }: { model: BikeModel } & Omit<BicycleCanvasProps, 'manifestUrl' | 'ownUrl' | 'attempt' | 'onContextLost' | 'onModel'>) {
  const store = useExplorerStore();
  const explode = useRef({ t: 0 });
  const [occluders, setOccluders] = useState<ReadonlySet<string>>(new Set());
  const probe = useOcclusionProbe(model, data, explode);
  const onSettled = useCallback((id: string | null) => setOccluders((prev) => { const next = probe(id); return next.size || prev.size ? next : prev; }), [probe]);
  return (
    <>
      <BikeView model={model} data={data} reducedMotion={reducedMotion} explode={explode.current} occluders={occluders} />
      {logo && <LogoBackdrop reducedMotion={reducedMotion} />}
      <CameraRig model={model} data={data} duration={cameraDuration} reducedMotion={reducedMotion} explodeTarget={() => (store.getState().mode === 'exploded' ? 1 : 0)} onSettled={onSettled} />
      <LabelProjector model={model} layer={labelLayer} columns={labelColumns} explode={explode.current} version={labelVersion} />
    </>
  );
}

/** W trybie automatycznym obniża jakość, gdy klatki trwają zbyt długo. Nie podnosi jej, żeby obraz nie migotał. */
function QualityGuard() {
  const store = useExplorerStore();
  const monitor = useRef(new FrameMonitor());
  useFrame((_, delta) => {
    const s = store.getState();
    if (s.quality !== 'auto' || s.tier === 'performance' || s.model.status !== 'ready') return;
    if (monitor.current.push(delta)) s.set({ tier: lowerTier(s.tier) });
  });
  return null;
}
