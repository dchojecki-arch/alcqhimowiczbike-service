/** Paleta materiałów PBR. Wartości kolorów w sRGB. */
export interface Mat { color: string; metal: number; rough: number; clearcoat?: number; emissive?: string }
export const MATERIALS: Record<string, Mat> = {
  rubber: { color: '#26282b', metal: 0, rough: 0.82 },
  sidewall: { color: '#8a6844', metal: 0, rough: 0.85 },
  black: { color: '#2b2e33', metal: 0.55, rough: 0.36 },
  plastic: { color: '#26292e', metal: 0, rough: 0.45 },
  carbon: { color: '#25282d', metal: 0.3, rough: 0.36, clearcoat: 0.8 },
  alu: { color: '#c3c8ce', metal: 0.95, rough: 0.32 },
  polished: { color: '#dfe3e8', metal: 1, rough: 0.16 },
  steel: { color: '#a9aeb5', metal: 1, rough: 0.36 },
  dark_steel: { color: '#5b6068', metal: 0.95, rough: 0.38 },
  chain: { color: '#b9b4a6', metal: 1, rough: 0.3 },
  gold: { color: '#a98a55', metal: 0.9, rough: 0.22 },
  brass: { color: '#c9a45c', metal: 1, rough: 0.28 },
  pad: { color: '#7a5542', metal: 0.1, rough: 0.9 },
  leather: { color: '#5b3b26', metal: 0, rough: 0.6 },
  saddle: { color: '#2a2c31', metal: 0, rough: 0.55 },
  glass: { color: '#0b1016', metal: 0.1, rough: 0.06, clearcoat: 1 },
  screen: { color: '#0c1a22', metal: 0, rough: 0.15, emissive: '#1c5a73' },
  lamp: { color: '#f3f6ff', metal: 0, rough: 0.2, emissive: '#cfe0ff' },
  lamp_red: { color: '#7d1015', metal: 0, rough: 0.25, emissive: '#c01822' },
  bottle: { color: '#cfd6dd', metal: 0, rough: 0.35 },
};
