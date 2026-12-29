import { Color, type IUniform, type Material, type MeshStandardMaterial } from 'three';

export interface PartUniforms { uAccent: IUniform<Color>; uFill: IUniform<number>; uRim: IUniform<number>; uGhost: IUniform<number>; [k: string]: IUniform }
export const createPartUniforms = (): PartUniforms => ({ uAccent: { value: new Color('#ffffff') }, uFill: { value: 0 }, uRim: { value: 0 }, uGhost: { value: 0 } });

/**
 * Kopiuje materiał i dodaje kontur oraz wypełnienie statusu. Wszystkie części korzystają
 * z jednego programu GPU, a różnią się tylko wartościami uniformów.
 */
export function createPartMaterial(source: Material, uniforms: PartUniforms): MeshStandardMaterial {
  const m = source.clone() as MeshStandardMaterial;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform vec3 uAccent;\nuniform float uFill;\nuniform float uRim;\nuniform float uGhost;\nvoid main() {')
      .replace('#include <opaque_fragment>', /* glsl */ `
        float partEdge = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.0);
        outgoingLight = mix(outgoingLight, vec3(0.30, 0.42, 0.55) * (0.25 + partEdge), uGhost);
        outgoingLight += uAccent * (uFill * (0.5 + 0.5 * partEdge) + uRim * partEdge * 1.5);
        diffuseColor.a *= mix(1.0, 0.05 + 0.16 * partEdge, uGhost);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'bike-part-v1';
  return m;
}

/** Przezroczystość włączamy tylko dla części wygaszanych, bo wymusza sortowanie. */
export function syncTransparency(m: Material, ghost: number) {
  const on = ghost > 0.001;
  if (m.transparent !== on) { m.transparent = on; m.needsUpdate = true; }
  m.depthWrite = ghost < 0.5;
}
