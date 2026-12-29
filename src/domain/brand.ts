/**
 * Jedyne źródło kolorów marki, odczytanych z logo: błękit #01a3d4 i dwie szarości. Korzystają z niego scena 3D, schemat i PDF.
 * Zmienne w `src/ui/styles.css` (:root) mają te same wartości, pilnuje tego test w `src/ui/ui.test.ts`.
 * Kolory statusów części są osobno w `status.ts`, bo mają stałe znaczenie.
 */
export const BRAND = {
  /** Błękit z logo. Główne przyciski, zaznaczenie, linki. */
  accent: '#01a3d4',
  accentHover: '#33bbe4',
  /** Tekst na tle akcentu. */
  onAccent: '#00141b',
  /** Tło strony i tła okien. */
  bg: '#0c0d0f',
  surface: '#1b1d20',
  /** Karty marki: paszport roweru. */
  cover: '#0d2832',
  coverGlow: '#015a77',
  coverText: '#cfe5ed',
  /** Akcent na białym papierze. */
  print: '#00749a',
} as const;
