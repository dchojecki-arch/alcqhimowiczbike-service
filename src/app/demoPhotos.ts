import type { DemoPhoto } from '../data/demo';

type Row = [bicycleId: string, componentId: string, date: string, category: DemoPhoto['category'], look: 'before' | 'after', description: string];
/** Rendery modelu, a nie zdjęcia prawdziwych rowerów. Każdy obraz ma podpis „Render demonstracyjny". */
const ROWS: Row[] = [
  ['bic_mtb', 'front_tire', '2026-03-15', 'BEFORE', 'before', 'Bieżnik starty na środku.'],
  ['bic_mtb', 'front_tire', '2026-03-15', 'AFTER', 'after', 'Nowa opona po montażu.'],
  ['bic_mtb', 'chain', '2026-05-20', 'BEFORE', 'before', 'Łańcuch przed wymianą.'],
  ['bic_mtb', 'chain', '2026-05-20', 'AFTER', 'after', 'Nowy łańcuch i wyczyszczony napęd.'],
  ['bic_mtb', 'front_brake_pads', '2026-08-15', 'BEFORE', 'before', 'Zużyte klocki przed demontażem.'],
  ['bic_mtb', 'front_brake_pads', '2026-08-15', 'AFTER', 'after', 'Nowe klocki po dotarciu.'],
  ['bic_mtb', 'cassette', '2026-12-12', 'DAMAGE', 'before', 'Zużyte środkowe koronki.'],
  ['bic_mtb', 'rear_derailleur', '2026-12-12', 'DAMAGE', 'before', 'Przerzutka po uderzeniu.'],
  ['bic_city', 'lights_rear', '2026-09-02', 'AFTER', 'after', 'Nowa lampa tylna.'],
];
export const DEMO_PHOTOS: DemoPhoto[] = ROWS.map(([bicycleId, componentId, date, category, look, description]) =>
  ({ bicycleId, componentId, date, category, description, url: `./demo/photos/${componentId}-${look}.webp`, thumb: `./demo/photos/${componentId}-${look}-s.webp` }));
