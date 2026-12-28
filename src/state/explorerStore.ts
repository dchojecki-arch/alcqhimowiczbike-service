import { createStore, useStore } from 'zustand';
import { createContext, useContext } from 'react';
import type { CameraView, Insets } from '../engine/cameraTypes';
import { NO_INSETS } from '../engine/cameraTypes';
import type { QualitySetting, QualityTier } from '../engine/quality';
import type { ViewMode } from '../engine/visualState';

export type PanelTab = 'overview' | 'history' | 'photos' | 'specs';
export type PanelView = 'details' | 'entry' | 'issue';
export type SelectionScope = 'part' | 'group';
export type CameraCommand = { type: 'view'; view: CameraView } | { type: 'focus'; id: string } | { type: 'zoom'; factor: number } | { type: 'orbit'; azimuth: number; polar: number };
export type ModelState =
  | { status: 'idle' } | { status: 'loading'; progress: number } | { status: 'ready' }
  | { status: 'missing' } | { status: 'error'; message: string };

export interface ExplorerState {
  mode: ViewMode;
  view: CameraView;
  selectedId: string | null;
  hoveredId: string | null;
  scope: SelectionScope;
  tab: PanelTab;
  panel: PanelView;
  renderer: '3d' | '2d';
  quality: QualitySetting;
  tier: QualityTier;
  model: ModelState;
  insets: Insets;
  /** Polecenie dla kamery. Zmiana `nonce` uruchamia je także wtedy, gdy treść się nie zmieniła. */
  camera: { command: CameraCommand; nonce: number };
  select(id: string | null, options?: { focus?: boolean; tab?: PanelTab }): void;
  hover(id: string | null): void;
  setMode(mode: ViewMode): void;
  setView(view: CameraView): void;
  zoom(factor: number): void;
  orbit(azimuth: number, polar: number): void;
  reset(): void;
  set(patch: Partial<Pick<ExplorerState, 'tab' | 'panel' | 'scope' | 'renderer' | 'quality' | 'tier' | 'model' | 'insets'>>): void;
}

export const createExplorerStore = (init: Partial<Pick<ExplorerState, 'renderer' | 'tier'>> = {}) =>
  createStore<ExplorerState>((set) => {
    const command = (c: CameraCommand) => (s: ExplorerState) => ({ camera: { command: c, nonce: s.camera.nonce + 1 } });
    return {
      mode: 'standard', view: 'perspective', selectedId: null, hoveredId: null, scope: 'part', tab: 'overview', panel: 'details',
      renderer: '3d', quality: 'auto', tier: 'balanced', model: { status: 'idle' }, insets: NO_INSETS,
      camera: { command: { type: 'view', view: 'perspective' }, nonce: 0 },
      ...init,
      select: (id, { focus = true, tab = 'overview' } = {}) => set((s) => ({
        selectedId: id, tab, panel: 'details',
        ...(id && focus ? command({ type: 'focus', id })(s) : {}),
        ...(!id && s.selectedId ? command({ type: 'view', view: s.view })(s) : {}),
      })),
      hover: (id) => set((s) => (s.hoveredId === id ? s : { hoveredId: id })),
      setMode: (mode) => set((s) => ({ mode, ...command(s.selectedId ? { type: 'focus', id: s.selectedId } : { type: 'view', view: s.view })(s) })),
      setView: (view) => set((s) => ({ view, ...command({ type: 'view', view })(s) })),
      zoom: (factor) => set(command({ type: 'zoom', factor })),
      orbit: (azimuth, polar) => set(command({ type: 'orbit', azimuth, polar })),
      reset: () => set((s) => ({ mode: 'standard', view: 'perspective', selectedId: null, hoveredId: null, panel: 'details', ...command({ type: 'view', view: 'perspective' })(s) })),
      set: (patch) => set(patch),
    };
  });

export type ExplorerStore = ReturnType<typeof createExplorerStore>;
export const ExplorerContext = createContext<ExplorerStore | null>(null);
export function useExplorerStore(): ExplorerStore {
  const s = useContext(ExplorerContext);
  if (!s) throw new Error('Brak ExplorerContext');
  return s;
}
export const useExplorer = <T,>(selector: (s: ExplorerState) => T): T => useStore(useExplorerStore(), selector);
