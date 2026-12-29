import { createContext, useContext } from 'react';
import type { BikeRepository } from '../data/repository';
import type { BicycleOverview, ComponentSummary, Permission, Session } from '../domain/entities';
import type { ComponentStatus } from '../domain/status';

export type SaveFile = (filename: string, blob: Blob) => Promise<void>;
export type Notify = (message: string, tone?: 'info' | 'error') => void;

export interface ExplorerData {
  repository: BikeRepository;
  session: Session;
  can(permission: Permission): boolean;
  overview: BicycleOverview;
  components: Map<string, ComponentSummary>;
  /** Rośnie po każdym zapisie i odświeża wszystkie zapytania o ten rower. */
  version: number;
  refresh(): void;
  notify: Notify;
  saveFile: SaveFile;
  statusOf(id: string): ComponentStatus;
  /** Jak model 3D pokazuje część: geometrią, hotspotem czy wcale. */
  binding(id: string): 'mesh' | 'hotspot' | 'none' | 'unknown';
  hotspotNote(id: string): string | null;
}
export const ExplorerDataContext = createContext<ExplorerData | null>(null);
export function useExplorerData(): ExplorerData {
  const c = useContext(ExplorerDataContext);
  if (!c) throw new Error('Brak ExplorerDataContext');
  return c;
}
