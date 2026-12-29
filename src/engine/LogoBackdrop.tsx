import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, ExtrudeGeometry, type Group, MathUtils, type Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { useExplorer } from '../state/explorerStore';
import { LOGO_PATHS, LOGO_SIZE } from '../ui/logoPaths';
import type { ViewMode } from './visualState';

const WIDTH = 2.2, DISTANCE = 1.7, SCALE = WIDTH / LOGO_SIZE.width;

/** Jasność logo. Gdy liczy się stan części, logo ciemnieje, a przy wybranej części i w widoku technicznym znika. */
export function logoLevel(mode: ViewMode, selected: boolean): number {
  if (selected || mode === 'technical' || mode === 'component') return 0;
  return mode === 'standard' ? 1 : mode === 'service' ? 0.3 : 0.15;
}

/** Ustawienie logo dla kąta kamery: stoi za rowerem, a przy widoku z góry kładzie się pod nim. */
export function logoPose(azimuth: number, elevation: number) {
  const lying = MathUtils.smoothstep(elevation, 0.6, 1.25);
  const back = DISTANCE * (1 - lying);
  return { x: -Math.sin(azimuth) * back, y: MathUtils.lerp(0.72 - back * Math.tan(Math.min(elevation, 1.2)) * 0.62, -0.5, lying), z: -Math.cos(azimuth) * back, tilt: -elevation * MathUtils.lerp(0.35, 1, lying) };
}

/** Przestrzenne logo firmy w tle. Obraca się za kamerą z lekkim opóźnieniem, więc przy ruchu widać jego grubość. Nie bierze udziału we wskazywaniu części. */
export function LogoBackdrop({ reducedMotion }: { reducedMotion: boolean }) {
  const group = useRef<Group>(null);
  const { camera, scene, invalidate } = useThree();
  const controls = useThree((s) => s.controls) as { target: Vector3 } | null;
  const level = useExplorer((s) => logoLevel(s.mode, s.selectedId !== null));
  const now = useRef({ azimuth: NaN, elevation: 0, level: 0, x: 0, z: 0 });

  const parts = useMemo(() => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg">${LOGO_PATHS.map((p) => `<path fill="${p.fill}" d="${p.d}"/>`).join('')}</svg>`;
    return new SVGLoader().parse(svg).paths.map((path, i) => {
      // Ogniwa nachodzą na siebie, więc każde kolejne stoi trochę bliżej.
      const chain = i > 0 && i < 4;
      const geometry = new ExtrudeGeometry(SVGLoader.createShapes(path), { depth: chain ? 7 : 5, curveSegments: 14, bevelEnabled: true, bevelThickness: 0.7, bevelSize: 0.35, bevelOffset: -0.35, bevelSegments: 2 });
      geometry.translate(-LOGO_SIZE.width / 2, -LOGO_SIZE.height / 2, chain ? i * 2.5 : 3).rotateX(Math.PI);
      geometry.scale(SCALE, SCALE, -SCALE);
      const base = new Color(LOGO_PATHS[i]!.fill);
      return { geometry, base, material: new MeshStandardMaterial({ color: base, metalness: 0.1, roughness: 0.55 }) };
    });
  }, []);
  useEffect(() => () => parts.forEach((p) => { p.geometry.dispose(); p.material.dispose(); }), [parts]);
  useEffect(() => invalidate(), [level, invalidate]);

  const view = useMemo(() => new Vector3(), []);
  useFrame((_, delta) => {
    const g = group.current;
    if (!g || !controls) return;
    view.copy(camera.position).sub(controls.target);
    const azimuth = Math.atan2(view.x, view.z), elevation = Math.asin(MathUtils.clamp(view.y / (view.length() || 1), -1, 1));
    const n = now.current, first = Number.isNaN(n.azimuth);
    const k = first || reducedMotion ? 1 : 1 - Math.exp(-Math.min(delta, 0.1) * 8);
    const turn = first ? 0 : MathUtils.euclideanModulo(azimuth - n.azimuth + Math.PI, Math.PI * 2) - Math.PI;
    n.azimuth = first ? azimuth : n.azimuth + turn * k;
    n.elevation += (elevation - n.elevation) * k;
    n.level += (level - n.level) * k;
    n.x += (controls.target.x - n.x) * k; n.z += (controls.target.z - n.z) * k;
    if (Math.abs(turn) * (1 - k) > 0.001 || Math.abs(elevation - n.elevation) > 0.001 || Math.abs(level - n.level) > 0.004) invalidate();
    const pose = logoPose(n.azimuth, n.elevation);
    g.position.set(n.x + pose.x, pose.y, n.z + pose.z);
    g.rotation.set(pose.tilt, n.azimuth, 0, 'YXZ');
    g.visible = n.level > 0.01;
    for (const p of parts) {
      // Własna mapa otoczenia pozwala przyciemnić odbicia tylko na logo.
      if (p.material.envMap !== scene.environment) { p.material.envMap = scene.environment; p.material.needsUpdate = true; }
      // Część światła świeci własnym kolorem, żeby błękit logo nie szarzał w cieniu.
      p.material.color.copy(p.base).multiplyScalar(n.level * 0.6); p.material.emissive.copy(p.base).multiplyScalar(n.level * 0.32); p.material.envMapIntensity = n.level * 0.45;
    }
  });
  return <group ref={group} name="logo">{parts.map((p, i) => <mesh key={i} geometry={p.geometry} material={p.material} raycast={noPick} />)}</group>;
}
const noPick: Mesh['raycast'] = () => {};
