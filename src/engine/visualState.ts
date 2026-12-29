import { BRAND } from '../domain/brand';
import { needsAction, STATUS_STYLES, type ComponentStatus } from '../domain/status';

export const VIEW_MODES = ['standard', 'exploded', 'component', 'service', 'technical'] as const;
export type ViewMode = (typeof VIEW_MODES)[number];

export const ACCENT = BRAND.accent;

export interface VisualState { accent: string; fill: number; rim: number; ghost: number }
export interface VisualContext {
  mode: ViewMode;
  selected: ReadonlySet<string>;
  hovered: ReadonlySet<string>;
  /** Części zasłaniające wybraną część. */
  occluders: ReadonlySet<string>;
}

/** Wygląd pojedynczej części. Funkcja czysta: kolor zależy tylko od statusu z danych i stanu interfejsu. */
export function visualState(id: string, status: ComponentStatus, ctx: VisualContext): VisualState {
  const s = STATUS_STYLES[status];
  if (ctx.selected.has(id)) return { accent: status === 'UNKNOWN' ? ACCENT : s.color, fill: Math.max(0.07, s.fill), rim: 0.85, ghost: 0 };

  const isolating = ctx.mode === 'component' && ctx.selected.size > 0;
  const ghost = isolating || ctx.occluders.has(id) ? 1 : 0;
  if (ctx.hovered.has(id)) return { accent: status === 'UNKNOWN' || status === 'GOOD' ? ACCENT : s.color, fill: 0.05 + s.fill * 0.5, rim: 0.7, ghost: ghost * 0.75 };
  if (ghost) return { accent: s.color, fill: 0, rim: 0, ghost };

  if (ctx.mode === 'service') return { accent: s.color, fill: s.fill, rim: s.rim, ghost: 0 };
  // Poza widokiem serwisowym przypominamy tylko o częściach wymagających działania.
  const k = needsAction(status) && ctx.mode !== 'technical' ? 0.55 : 0;
  return { accent: s.color, fill: s.fill * k, rim: s.rim * k, ghost: 0 };
}
