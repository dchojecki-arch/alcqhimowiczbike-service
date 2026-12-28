import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useMemo, useRef } from 'react';
import { Color, Vector3 } from 'three';
import { useExplorer, useExplorerStore } from '../state/explorerStore';
import { syncTransparency } from './materials';
import { applyExplode, type BikeModel } from './modelLoader';
import { enableFastRaycast, pickAt } from './picker';
import type { SceneData } from './sceneTypes';
import { visualState } from './visualState';

interface Props { model: BikeModel; data: SceneData; reducedMotion: boolean; explode: { t: number }; occluders: ReadonlySet<string> }

/** Rysuje rower i odwzorowuje stan aplikacji na materiały. React nie renderuje się co klatkę. */
export function BikeView({ model, data, reducedMotion, explode, occluders }: Props) {
  const { gl, camera, invalidate } = useThree();
  const store = useExplorerStore();
  const mode = useExplorer((s) => s.mode);
  const selectedId = useExplorer((s) => s.selectedId);
  const hoveredId = useExplorer((s) => s.hoveredId);

  // Części opcjonalne, których ten rower nie ma, znikają z modelu poglądowego.
  const pickable = useMemo(() => {
    const list = [];
    for (const part of model.parts.values()) {
      const present = data.hasPart(part.id);
      for (const n of part.nodes) n.object.visible = present || !data.isOptional(part.id);
      if (present) list.push(...part.meshes);
    }
    enableFastRaycast(list);
    return list;
  }, [model, data]);
  useEffect(() => { invalidate(); }, [pickable, invalidate]);

  useEffect(() => {
    const target = mode === 'exploded' ? 1 : 0;
    const apply = () => { applyExplode(model, explode.t); invalidate(); };
    if (explode.t === target) { apply(); return; }
    const tween = gsap.to(explode, { t: target, duration: reducedMotion ? 0 : 0.9, ease: 'power3.inOut', onUpdate: apply, onComplete: apply });
    return () => { tween.kill(); };
  }, [mode, model, explode, reducedMotion, invalidate]);

  useEffect(() => {
    const ctx = {
      mode, occluders,
      selected: new Set(selectedId ? data.leavesOf(selectedId) : []),
      hovered: new Set(hoveredId ? data.leavesOf(hoveredId) : []),
    };
    const tweens: gsap.core.Tween[] = [];
    const color = new Color();
    for (const part of model.parts.values()) {
      const v = visualState(part.id, data.statusOf(part.id), ctx);
      const u = part.uniforms;
      color.set(v.accent);
      const now = { r: u.uAccent.value.r, g: u.uAccent.value.g, b: u.uAccent.value.b, fill: u.uFill.value, rim: u.uRim.value, ghost: u.uGhost.value };
      if (Math.abs(now.fill - v.fill) + Math.abs(now.rim - v.rim) + Math.abs(now.ghost - v.ghost) + Math.abs(now.r - color.r) + Math.abs(now.g - color.g) + Math.abs(now.b - color.b) < 1e-3) continue;
      const write = () => {
        u.uAccent.value.setRGB(now.r, now.g, now.b); u.uFill.value = now.fill; u.uRim.value = now.rim; u.uGhost.value = now.ghost;
        for (const m of part.meshes) for (const x of Array.isArray(m.material) ? m.material : [m.material]) syncTransparency(x, now.ghost);
        invalidate();
      };
      tweens.push(gsap.to(now, { r: color.r, g: color.g, b: color.b, fill: v.fill, rim: v.rim, ghost: v.ghost, duration: reducedMotion ? 0 : 0.22, ease: 'power2.out', onUpdate: write, onComplete: write }));
    }
    return () => tweens.forEach((t) => t.kill());
  }, [model, data, mode, selectedId, hoveredId, occluders, reducedMotion, invalidate]);

  const down = useRef<{ x: number; y: number; at: number; id: number } | null>(null);
  useEffect(() => {
    const el = gl.domElement;
    let frame = 0;
    let touches = 0;
    const pick = (e: PointerEvent) => pickAt(e.clientX, e.clientY, el.getBoundingClientRect(), camera, pickable, e.pointerType === 'mouse' ? 6 : 14);
    const onDown = (e: PointerEvent) => { touches++; down.current = touches === 1 ? { x: e.clientX, y: e.clientY, at: performance.now(), id: e.pointerId } : null; };
    const onUp = (e: PointerEvent) => {
      touches = Math.max(0, touches - 1);
      const d = down.current;
      down.current = null;
      if (!d || d.id !== e.pointerId || e.button !== 0) return;
      const slop = e.pointerType === 'mouse' ? 5 : 12;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > slop || performance.now() - d.at > 600) return;
      const id = pick(e);
      store.getState().select(id && data.resolvePick(id));
    };
    const onCancel = () => { touches = 0; down.current = null; };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const id = pick(e);
        el.style.cursor = id ? 'pointer' : 'grab';
        store.getState().hover(id && data.resolvePick(id));
      });
    };
    const onLeave = () => { cancelAnimationFrame(frame); store.getState().hover(null); };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onCancel);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerleave', onLeave);
      removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onCancel);
    };
  }, [gl, camera, pickable, data, store]);

  return <primitive object={model.root} dispose={null} />;
}

/** Punkt zaczepienia etykiety: środek obrysu części albo hotspot. */
export function anchorOf(model: BikeModel, id: string, t: number): Vector3 | null {
  const p = model.parts.get(id);
  if (p) {
    const c = p.box.getCenter(new Vector3());
    // Środek pary symetrycznych elementów wypada w powietrzu, więc bierzemy środek pierwszej siatki.
    if (p.box.max.z - p.box.min.z > 0.3 && p.id !== 'handlebar') c.z = p.box.max.z - 0.02;
    if (p.id.endsWith('_tire') || p.id.endsWith('_rim')) { const r = (p.box.max.y - p.box.min.y) / 2; const a = p.id.endsWith('_tire') ? 2.2 : 0.9; c.x += Math.cos(a) * r * (p.id.startsWith('front') ? -1 : 1) * -0.96; c.y += Math.sin(a) * r * 0.96; }
    return c.add(p.explode.clone().multiplyScalar(t));
  }
  const h = model.hotspots.get(id);
  return h ? new Vector3(...h.position) : null;
}
