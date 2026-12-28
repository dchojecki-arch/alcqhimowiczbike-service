import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useMemo, useRef } from 'react';
import { Box3, Spherical, Vector3, type PerspectiveCamera } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useExplorer, useExplorerStore } from '../state/explorerStore';
import { focusPose, MAX_POLAR, MIN_POLAR, planPath, viewPose, type Pose, type Viewport } from './cameraMath';
import type { Insets } from './cameraTypes';
import { partBox, type BikeModel } from './modelLoader';
import type { SceneData } from './sceneTypes';

interface Props { model: BikeModel; data: SceneData; duration: number; reducedMotion: boolean; explodeTarget: () => number; onSettled(id: string | null): void }

export function CameraRig({ model, data, duration, reducedMotion, explodeTarget, onSettled }: Props) {
  const { camera, size, gl, invalidate } = useThree();
  const cam = camera as PerspectiveCamera;
  const controls = useRef<OrbitControlsImpl>(null);
  const store = useExplorerStore();
  const command = useExplorer((s) => s.camera);
  const insets = useExplorer((s) => s.insets);
  const shown = useRef<Insets>({ ...insets });
  const move = useRef<gsap.core.Tween | null>(null);
  const placed = useRef(false);

  const viewport = useMemo((): Viewport => ({ width: size.width, height: size.height, fov: cam.fov, insets }), [size.width, size.height, cam, insets]);
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;

  const applyOffset = useMemo(() => () => {
    const i = shown.current;
    cam.setViewOffset(size.width, size.height, (i.right - i.left) / 2, (i.bottom - i.top) / 2, size.width, size.height);
    invalidate();
  }, [cam, size.width, size.height, invalidate]);

  // Przesunięcie kadru tak, aby rower stał na środku wolnego miejsca między panelami.
  useEffect(() => {
    const tween = gsap.to(shown.current, { ...insets, duration: reducedMotion || !placed.current ? 0 : 0.45, ease: 'power3.out', onUpdate: applyOffset, onComplete: applyOffset });
    return () => { tween.kill(); };
  }, [insets, applyOffset, reducedMotion]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const t = explodeTarget();
    const boxes = new Map([...model.parts].filter(([, p]) => p.nodes[0]?.object.visible !== false).map(([id, p]) => [id, partBox(p, t)]));
    const obstacles = [...model.parts.values()].flatMap((p) => p.nodes[0]?.object.visible === false ? [] : p.obstacles.map((b) => b.clone().translate(p.explode.clone().multiplyScalar(t))));
    const whole = [...boxes.values()].reduce((b, x) => b.union(x), new Box3());
    const from: Pose = { position: cam.position.clone(), target: c.target.clone() };
    const cmd = command.command;
    let to: Pose;
    let focused: string | null = null;

    if (cmd.type === 'zoom') {
      const offset = from.position.clone().sub(from.target);
      offset.setLength(Math.min(c.maxDistance, Math.max(c.minDistance, offset.length() * cmd.factor)));
      to = { target: from.target, position: from.target.clone().add(offset) };
      focused = store.getState().selectedId;
    } else if (cmd.type === 'orbit') {
      const sph = new Spherical().setFromVector3(from.position.clone().sub(from.target));
      sph.theta += cmd.azimuth;
      sph.phi = Math.min(c.maxPolarAngle, Math.max(c.minPolarAngle, sph.phi + cmd.polar));
      to = { target: from.target, position: from.target.clone().add(new Vector3().setFromSpherical(sph)) };
      focused = store.getState().selectedId;
    } else if (cmd.type === 'focus') {
      const leaves = data.leavesOf(cmd.id);
      const box = new Box3();
      const direction = new Vector3();
      for (const id of leaves) {
        const p = model.parts.get(id);
        const h = model.hotspots.get(id);
        if (p && boxes.has(id)) { box.union(boxes.get(id)!); direction.add(p.viewDirection.clone().normalize()); }
        else if (h) box.union(new Box3().setFromCenterAndSize(new Vector3(...h.position), new Vector3().setScalar(h.radius * 2.4)));
      }
      // Model nie pokazuje tej części. Zostawiamy widok, a dane otwiera panel.
      if (box.isEmpty()) { onSettled(null); return; }
      if (direction.lengthSq() < 0.05) direction.set(0.35, 0.22, box.getCenter(new Vector3()).z < -0.01 ? -1 : 1);
      to = focusPose(box, direction, viewportRef.current, obstacles);
      focused = cmd.id;
    } else to = viewPose(cmd.view, whole, viewportRef.current);

    move.current?.kill();
    onSettled(null);
    const local = cmd.type === 'zoom' || cmd.type === 'orbit';
    const path = local ? (k: number): Pose => ({ target: to.target, position: from.position.clone().lerp(to.position, k) }) : planPath(from, to, model.bounds.getCenter(new Vector3()), obstacles);
    const apply = (k: number) => { const p = path(k); cam.position.copy(p.position); c.target.copy(p.target); cam.lookAt(p.target); invalidate(); };
    const finish = () => { c.enabled = true; c.update(); invalidate(); onSettled(focused); };
    const jump = reducedMotion || !placed.current;
    placed.current = true;
    if (jump) { apply(1); finish(); return; }
    c.enabled = false;
    const proxy = { k: 0 };
    move.current = gsap.to(proxy, { k: 1, duration: (local ? 0.35 : 1) * (duration / 1000), ease: 'power3.inOut', onUpdate: () => apply(proxy.k), onComplete: finish });
    // Rozmiar okna i dane nie wywołują ruchu. Robi to tylko nowe polecenie albo nowy model.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command, model]);

  // Dotknięcie roweru w trakcie przejazdu od razu oddaje sterowanie.
  useEffect(() => {
    const el = gl.domElement;
    const stop = () => { if (move.current?.isActive()) { move.current.kill(); if (controls.current) { controls.current.enabled = true; controls.current.update(); } } };
    el.addEventListener('pointerdown', stop, true);
    el.addEventListener('wheel', stop, { capture: true, passive: true });
    return () => { el.removeEventListener('pointerdown', stop, true); el.removeEventListener('wheel', stop, true); move.current?.kill(); };
  }, [gl]);

  useFrame(() => {
    const el = gl.domElement.parentElement?.parentElement?.parentElement;
    const c = controls.current;
    if (el && c) { el.dataset.cameraDistance = cam.position.distanceTo(c.target).toFixed(3); el.dataset.cameraAzimuth = c.getAzimuthalAngle().toFixed(3); }
  });

  return <OrbitControls ref={controls} makeDefault enablePan={false} enableDamping dampingFactor={0.08} rotateSpeed={0.75} zoomSpeed={0.7} minDistance={0.22} maxDistance={7} minPolarAngle={MIN_POLAR} maxPolarAngle={MAX_POLAR} />;
}
