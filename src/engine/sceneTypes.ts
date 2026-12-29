import type { ComponentStatus } from '../domain/status';

export interface SceneLabel { id: string; text: string; color: string | null; /** Punkt w układzie modelu. */ kind: 'mesh' | 'hotspot' }

/** Wszystko, czego silnik potrzebuje z danych. Silnik nie zna API ani encji serwisowych. */
export interface SceneData {
  /** Status każdej części wyliczony z historii serwisowej. */
  statusOf(id: string): ComponentStatus;
  /** Czy rower użytkownika ma tę część. */
  hasPart(id: string): boolean;
  /** Czy część może zniknąć, gdy rower jej nie ma. */
  isOptional(id: string): boolean;
  /** Pojedyncze części wybranego elementu (dla zespołu więcej niż jedna). */
  leavesOf(id: string): string[];
  /** Na co zamienić kliknięcie, zależnie od trybu wyboru części lub zespołu. */
  resolvePick(id: string): string;
}
