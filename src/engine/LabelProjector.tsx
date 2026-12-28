import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, type RefObject } from 'react';
import { Vector3 } from 'three';
import { useExplorer } from '../state/explorerStore';
import { anchorOf } from './BikeView';
import { layoutLabels, type LabelInput } from './labelLayout';
import type { BikeModel } from './modelLoader';

/**
 * Rzutuje punkty części na ekran i ustawia przyciski HTML leżące nad sceną.
 * Zapisuje style bezpośrednio, więc ruch kamery nie renderuje Reacta.
 */
export function LabelProjector({ model, layer, columns, explode, version }: { model: BikeModel; layer: RefObject<HTMLDivElement | null>; columns: boolean; explode: { t: number }; version: string }) {
  const { camera, size, invalidate } = useThree();
  const insets = useExplorer((s) => s.insets);
  const cache = useRef(new Map<string, { w: number; h: number }>());
  useEffect(() => { cache.current.clear(); invalidate(); }, [version, columns, invalidate]);
  const p = useRef(new Vector3());

  useFrame(() => {
    const root = layer.current;
    if (!root) return;
    const buttons = [...root.querySelectorAll<HTMLElement>('[data-anchor]')];
    if (!buttons.length) return;
    const items: LabelInput[] = [];
    const els = new Map<string, HTMLElement>();
    for (const el of buttons) {
      const id = el.dataset.anchor!;
      const a = anchorOf(model, id, explode.t);
      if (!a) { el.style.visibility = 'hidden'; continue; }
      p.current.copy(a).project(camera);
      if (p.current.z > 1 || Math.abs(p.current.x) > 1.15 || Math.abs(p.current.y) > 1.15) { el.style.visibility = 'hidden'; continue; }
      if (!columns || el.dataset.marker !== undefined) {
        el.style.visibility = 'visible';
        el.style.transform = `translate(${(((p.current.x + 1) / 2) * size.width).toFixed(1)}px,${(((1 - p.current.y) / 2) * size.height).toFixed(1)}px) translate(-50%,-50%)`;
        continue;
      }
      let s = cache.current.get(id);
      if (!s) { s = { w: el.offsetWidth, h: el.offsetHeight }; cache.current.set(id, s); }
      els.set(id, el);
      items.push({ id, x: ((p.current.x + 1) / 2) * size.width, y: ((1 - p.current.y) / 2) * size.height, width: s.w, height: s.h });
    }
    const line = (id: string) => root.querySelector<SVGLineElement>(`line[data-line="${id}"]`);
    const placed = layoutLabels(items, { left: insets.left + 16, right: size.width - insets.right - 16, top: insets.top + 12, bottom: size.height - insets.bottom - 12 });
    const seen = new Set(placed.map((l) => l.id));
    for (const i of items) if (!seen.has(i.id)) { els.get(i.id)!.style.visibility = 'hidden'; line(i.id)?.setAttribute('opacity', '0'); }
    for (const l of placed) {
      const el = els.get(l.id)!;
      el.style.visibility = 'visible';
      el.style.transform = `translate(${l.left.toFixed(1)}px,${l.top.toFixed(1)}px)`;
      const n = line(l.id);
      if (n) { n.setAttribute('opacity', '1'); n.setAttribute('x1', l.line.x.toFixed(1)); n.setAttribute('y1', l.line.y.toFixed(1)); n.setAttribute('x2', l.anchor.x.toFixed(1)); n.setAttribute('y2', l.anchor.y.toFixed(1)); }
    }
  });
  return null;
}
