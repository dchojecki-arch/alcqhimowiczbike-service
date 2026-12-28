import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import { useMemo } from 'react';
import { AdditiveBlending, CanvasTexture } from 'three';
import { BRAND } from '../domain/brand';
import type { QualityProfile } from './quality';

/** Studio oświetleniowe zbudowane z powierzchni świecących, bez plików HDR z sieci. */
export function Stage({ profile, modelKey, exploded }: { profile: QualityProfile; modelKey: string; exploded: boolean }) {
  const pool = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    r.addColorStop(0, 'rgba(92,112,120,.30)'); r.addColorStop(0.45, 'rgba(58,74,81,.12)'); r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
    return new CanvasTexture(c);
  }, []);
  return (
    <>
      <color attach="background" args={[BRAND.bg]} />
      <Environment key={profile.envResolution} resolution={profile.envResolution} frames={1}>
        <Lightformer form="rect" intensity={4.6} position={[0, 4.5, 0.6]} rotation-x={Math.PI / 2} scale={[6, 2.2, 1]} color="#ffffff" />
        <Lightformer form="rect" intensity={3.4} position={[1.5, 1.6, 5]} scale={[5, 1.1, 1]} color="#f1f6f8" />
        <Lightformer form="rect" intensity={3} position={[-1.5, 1.8, -5]} rotation-y={Math.PI} scale={[5, 1.4, 1]} color="#cfe6ee" />
        <Lightformer form="rect" intensity={4} position={[-5, 1.4, 0]} rotation-y={Math.PI / 2} scale={[1.2, 3, 1]} color="#8fd4ea" />
        <Lightformer form="rect" intensity={2.6} position={[5, 1.2, 0]} rotation-y={-Math.PI / 2} scale={[1.6, 2.4, 1]} color="#ffffff" />
        <Lightformer form="rect" intensity={0.6} position={[0, -2, 0]} rotation-x={-Math.PI / 2} scale={[8, 8, 1]} color="#4d5c62" />
      </Environment>
      <directionalLight position={[2.5, 4, 3.5]} intensity={1.1} color="#ffffff" />
      <directionalLight position={[-3, 2, -4]} intensity={0.9} color="#9ad8ec" />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.004} renderOrder={-2}>
        <circleGeometry args={[2.6, 64]} />
        <meshBasicMaterial map={pool} transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
      </mesh>
      {!exploded && <ContactShadows key={modelKey + profile.shadowResolution} frames={1} position={[0.18, 0, 0]} scale={2.6} far={0.9} blur={1.6} opacity={0.75} resolution={profile.shadowResolution} color="#000000" />}
    </>
  );
}
