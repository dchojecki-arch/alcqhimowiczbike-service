export const QUALITY_TIERS = ['high', 'balanced', 'performance'] as const;
export type QualityTier = (typeof QUALITY_TIERS)[number];
export type QualitySetting = 'auto' | QualityTier;

export interface QualityProfile { maxDpr: number; postprocessing: boolean; ambientOcclusion: boolean; shadowResolution: number; envResolution: number }
export const QUALITY_PROFILES: Record<QualityTier, QualityProfile> = {
  high: { maxDpr: 2, postprocessing: true, ambientOcclusion: true, shadowResolution: 1024, envResolution: 256 },
  balanced: { maxDpr: 1.5, postprocessing: true, ambientOcclusion: false, shadowResolution: 512, envResolution: 128 },
  performance: { maxDpr: 1, postprocessing: false, ambientOcclusion: false, shadowResolution: 256, envResolution: 64 },
};

export interface DeviceHints { cores: number; memory: number | null; coarsePointer: boolean; renderer: string }

/** Pierwszy wybór jakości. Później koryguje go pomiar czasu klatki. */
export function initialTier(h: DeviceHints): QualityTier {
  if (/swiftshader|llvmpipe|software|basic render/i.test(h.renderer)) return 'performance';
  if (h.cores <= 4 && (h.memory ?? 8) <= 4) return 'performance';
  if (h.coarsePointer || h.cores <= 6 || (h.memory ?? 8) <= 4) return 'balanced';
  return 'high';
}

/** Zbiera czasy kolejnych klatek ruchu i mówi, kiedy obniżyć jakość. */
export class FrameMonitor {
  private samples: number[] = [];
  constructor(private limitMs = 26, private window = 50) {}
  /** `delta` w sekundach. Przerwy między ruchami (renderowanie na żądanie) pomijamy. */
  push(delta: number): boolean {
    if (delta > 0.25) { this.samples = []; return false; }
    this.samples.push(delta * 1000);
    if (this.samples.length < this.window) return false;
    const sorted = [...this.samples].sort((a, b) => a - b);
    this.samples = [];
    return sorted[Math.floor(sorted.length / 2)]! > this.limitMs;
  }
}
export const lowerTier = (t: QualityTier): QualityTier => (t === 'high' ? 'balanced' : 'performance');

export interface WebGLProbe { ok: boolean; renderer: string }
export function probeWebGL(): WebGLProbe {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { ok: false, renderer: '' };
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { ok: true, renderer };
  } catch { return { ok: false, renderer: '' }; }
}
