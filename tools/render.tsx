/** Strona pomocnicza: sam silnik 3D bez interfejsu. Używa jej skrypt miniatur. */
import { createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { leafIds, requireRegistryEntry } from '../src/domain/registry';
import type { ComponentStatus } from '../src/domain/status';
import BicycleCanvas from '../src/engine/BicycleCanvas';
import type { QualityTier } from '../src/engine/quality';
import { createExplorerStore, ExplorerContext } from '../src/state/explorerStore';

const q = new URLSearchParams(location.search);
const store = createExplorerStore();
store.getState().set({ quality: (q.get('q') ?? 'high') as QualityTier });
const statuses = Object.fromEntries((q.get('status') ?? '').split(',').filter(Boolean).map((s) => s.split(':'))) as Record<string, ComponentStatus>;
const data = {
  statusOf: (id: string) => statuses[id] ?? 'UNKNOWN', hasPart: () => true, isOptional: (id: string) => requireRegistryEntry(id).optional, leavesOf: leafIds, resolvePick: (id: string) => id,
} as const;
Object.assign(window, { store });
createRoot(document.getElementById('r')!).render(
  <ExplorerContext value={store}>
    <BicycleCanvas manifestUrl={`/models/bicycles/${q.get('m') ?? 'mountain-bike'}/manifest.json`} attempt={0} data={data} labelLayer={createRef()} labelColumns={false} labelVersion="" reducedMotion logo={false} onContextLost={() => {}} />
  </ExplorerContext>,
);
