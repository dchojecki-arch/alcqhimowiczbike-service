import { z } from 'zod';

export const COMPONENT_STATUSES = ['GOOD', 'ATTENTION', 'WORN', 'REPAIR', 'REPLACED', 'UNKNOWN'] as const;
export const componentStatusSchema = z.enum(COMPONENT_STATUSES);
export type ComponentStatus = z.infer<typeof componentStatusSchema>;

export interface StatusStyle {
  label: string;
  /** Etykieta używana przez serwisanta przy diagnozie. */
  diagnosis: string;
  description: string;
  color: string;
  /** Kształt znacznika. Status nigdy nie jest komunikowany samym kolorem. */
  glyph: 'check' | 'eye' | 'wave' | 'cross' | 'swap' | 'dash';
  /** Udział wypełnienia i konturu w podświetleniu modelu (0..1). */
  fill: number;
  rim: number;
}

export const STATUS_STYLES: Record<ComponentStatus, StatusStyle> = {
  GOOD: { label: 'Sprawny', diagnosis: 'Sprawny', description: 'Część działa prawidłowo.', color: '#5fd6a0', glyph: 'check', fill: 0, rim: 0 },
  ATTENTION: { label: 'Wymaga kontroli', diagnosis: 'Do obserwacji', description: 'Część działa, ale trzeba ją obserwować.', color: '#f5cf57', glyph: 'eye', fill: 0.05, rim: 0.85 },
  WORN: { label: 'Zużyty', diagnosis: 'Zużyty', description: 'Część osiągnęła granicę zużycia.', color: '#ff9440', glyph: 'wave', fill: 0.34, rim: 0.7 },
  REPAIR: { label: 'Wymaga naprawy', diagnosis: 'Uszkodzony', description: 'Część jest uszkodzona i wymaga naprawy.', color: '#ff5147', glyph: 'cross', fill: 0.48, rim: 0.8 },
  REPLACED: { label: 'Wymieniony', diagnosis: 'Wymieniony', description: 'Część wymieniono przy ostatniej usłudze.', color: '#58a6ff', glyph: 'swap', fill: 0.07, rim: 0.7 },
  UNKNOWN: { label: 'Brak danych', diagnosis: 'Brak danych', description: 'Nie ma jeszcze wpisu serwisowego.', color: '#98a2b3', glyph: 'dash', fill: 0, rim: 0 },
};

/** Statusy, które serwisant może nadać. UNKNOWN oznacza brak danych, więc nie jest diagnozą. */
export const DIAGNOSIS_STATUSES = ['GOOD', 'ATTENTION', 'WORN', 'REPAIR', 'REPLACED'] as const satisfies readonly ComponentStatus[];

const SEVERITY: Record<ComponentStatus, number> = { UNKNOWN: 0, GOOD: 1, REPLACED: 2, ATTENTION: 3, WORN: 4, REPAIR: 5 };

export const statusSeverity = (s: ComponentStatus) => SEVERITY[s];
export const needsAction = (s: ComponentStatus) => SEVERITY[s] >= SEVERITY.ATTENTION;

/** Status zespołu to najpoważniejszy status spośród jego części. */
export function worstStatus(list: readonly ComponentStatus[]): ComponentStatus {
  return list.reduce<ComponentStatus>((worst, s) => (SEVERITY[s] > SEVERITY[worst] ? s : worst), 'UNKNOWN');
}
