import { createContext, useContext, useState } from 'react';
import { toServiceError } from '../data/query';
import type { BikeRepository } from '../data/repository';
import type { BicycleOverview, Permission, Session } from '../domain/entities';
import type { Notify, SaveFile } from '../ui/context';

export const VIEWS = { bike: 'rower', calendar: 'kalendarz', estimates: 'kosztorysy', passport: 'paszport', loyalty: 'karta', clients: 'klienci', shop: 'serwis' } as const;
export type View = keyof typeof VIEWS;

/** Co widok ma od razu otworzyć po przejściu z innego ekranu. */
export type Intent = 'book' | 'receive' | 'cards';
export interface AppData {
  repository: BikeRepository; session: Session; demo: boolean;
  /** Wybrany rower. Pusta baza jeszcze go nie ma, a serwisant musi móc dodać pierwszy. */
  overview: BicycleOverview | null;
  can(p: Permission): boolean;
  /** Rośnie po każdym zapisie i odświeża zapytania. */
  version: number; refresh(): void;
  notify: Notify; saveFile: SaveFile;
  intent: Intent | null;
  open(view: View, options?: { bicycleId?: string; componentId?: string; intent?: Intent }): void;
}
export const AppContext = createContext<AppData | null>(null);
/** Dla ekranów, które działają także bez żadnego roweru. */
export function useShell(): AppData {
  const c = useContext(AppContext);
  if (!c) throw new Error('Brak AppContext');
  return c;
}
/** Dla ekranów wybranego roweru. */
export function useApp(): AppData & { overview: BicycleOverview } {
  const c = useShell();
  if (!c.overview) throw new Error('Ten ekran wymaga roweru');
  return c as AppData & { overview: BicycleOverview };
}

/** Zapis z formularza: blokada podwójnego kliknięcia, błędy pól i komunikat po sukcesie. */
export function useSave() {
  const { refresh, notify } = useShell();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  async function save<T>(work: () => Promise<T>, message: string): Promise<T | undefined> {
    setBusy(true);
    try { const r = await work(); setErrors({}); notify(message); refresh(); return r; }
    catch (e) { const s = toServiceError(e); setErrors({ ...s.fields, form: s.message }); if (s.code === 'CONFLICT') refresh(); return undefined; }
    finally { setBusy(false); }
  }
  return { busy, errors, setErrors, save };
}
