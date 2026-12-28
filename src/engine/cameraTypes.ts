/** Typy kamery bez importu Three.js, żeby interfejs nie pobierał silnika. */
export interface Insets { top: number; right: number; bottom: number; left: number }
export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
export const CAMERA_VIEWS = ['perspective', 'front', 'side', 'rear', 'top'] as const;
export type CameraView = (typeof CAMERA_VIEWS)[number];
