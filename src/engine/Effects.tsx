import { Bloom, EffectComposer, N8AO } from '@react-three/postprocessing';
import { Effect } from 'postprocessing';
import { useMemo } from 'react';

/** Zmiękcza tylko prześwietlenia. Ciemne tony i kolor tła interfejsu zostają bez zmian. */
class HighlightRolloff extends Effect {
  constructor() {
    super('HighlightRolloff', /* glsl */ `
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = max(inputColor.rgb, 0.0);
        vec3 soft = 0.7 + 0.3 * (1.0 - exp(-(c - 0.7) / 0.3));
        outputColor = vec4(mix(c, soft, step(0.7, c)), inputColor.a);
      }`);
  }
}

export default function Effects({ ambientOcclusion }: { ambientOcclusion: boolean }) {
  const rolloff = useMemo(() => new HighlightRolloff(), []);
  const bloom = <Bloom mipmapBlur intensity={0.45} luminanceThreshold={1} luminanceSmoothing={0.2} radius={0.55} />;
  return ambientOcclusion ? (
    <EffectComposer multisampling={4}>
      <N8AO aoRadius={0.05} distanceFalloff={0.4} intensity={1.6} halfRes quality="medium" />
      {bloom}
      <primitive object={rolloff} dispose={null} />
    </EffectComposer>
  ) : (
    <EffectComposer multisampling={4} enableNormalPass={false}>
      {bloom}
      <primitive object={rolloff} dispose={null} />
    </EffectComposer>
  );
}
