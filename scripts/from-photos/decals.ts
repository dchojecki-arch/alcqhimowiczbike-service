/** Przenosi napisy i naklejki ze zdjęć na powierzchnię modelu. */
import type { Page } from '@playwright/test';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import type { z } from 'zod';
import { requireRegistryEntry } from '../../src/domain/registry';
import { buildBike, type BikeBuilder, type BikeSpec } from '../models/bike';
import type { Decal } from '../models/write';
import { locate, onPlane, rayThrough, type Fit, type Pose, type V2, type V3 } from './fit';
import type { inputSchema } from './input';

type Input = z.infer<typeof inputSchema>;
interface Camera { plik: string; size: V2; focal: number; steer: number; pose: Pose }

/** Przekształcenie rzutowe kwadratu jednostkowego na czworokąt. Rogi: (0,0), (1,0), (1,1), (0,1). */
export function unitTo(q: readonly V2[]): (u: number, v: number) => V2 {
  const [a, b, c, d] = q as [V2, V2, V2, V2];
  const sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1];
  const x1 = b[0] - c[0], x2 = d[0] - c[0], y1 = b[1] - c[1], y2 = d[1] - c[1];
  const det = x1 * y2 - x2 * y1;
  const g = (sx * y2 - x2 * sy) / det, h = (x1 * sy - sx * y1) / det;
  return (u, v) => {
    const w = g * u + h * v + 1;
    return [((b[0] - a[0] + g * b[0]) * u + (d[0] - a[0] + h * d[0]) * v + a[0]) / w, ((b[1] - a[1] + g * b[1]) * u + (d[1] - a[1] + h * d[1]) * v + a[1]) / w];
  };
}

/** Szuka miejsca, w które na modelu trafia promień z aparatu. Przód roweru na zdjęciu bywa skręcony, w modelu stoi prosto. */
function aimer(spec: BikeSpec, bike: BikeBuilder) {
  const ha = (spec.ha * Math.PI) / 180;
  const axis = new THREE.Vector3(-Math.cos(ha), Math.sin(ha), 0), top = new THREE.Vector3(spec.reach, spec.bb + spec.stack, 0);
  const meshes = new Map<string, MeshBVH>();
  const mesh = (id: string) => {
    let m = meshes.get(id);
    if (!m) {
      const part = bike.parts.get(id);
      if (!part) throw new Error(`W modelu nie ma części ${id}, więc nie można umieścić na niej napisu.`);
      const g = mergeGeometries(part.pieces.map((p) => { const q = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone(); q.deleteAttribute('uv'); return q; }));
      m = new MeshBVH(g);
      meshes.set(id, m);
    }
    return m;
  };
  const ray = new THREE.Raycaster();
  return (cam: Camera | 'z góry', px: V2, id: string) => {
    if (cam === 'z góry') {
      ray.set(new THREE.Vector3(px[0] / 1000, 3, px[1] / 1000), new THREE.Vector3(0, -1, 0));
      const top = mesh(id).raycastFirst(ray.ray);
      return top && { point: top.point, normal: top.face!.normal.clone().normalize() };
    }
    const r = rayThrough(cam.pose, cam.focal, cam.size, px);
    const eye = new THREE.Vector3(...r.eye), dir = new THREE.Vector3(...r.dir).normalize();
    if (['front', 'cockpit'].includes(requireRegistryEntry(id).groups[0]!)) { const a = (-cam.steer * Math.PI) / 180; eye.sub(top).applyAxisAngle(axis, a).add(top); dir.applyAxisAngle(axis, a); }
    ray.set(eye, dir);
    const hit = mesh(id).raycastFirst(ray.ray);
    return hit && { point: hit.point, normal: hit.face!.normal.clone().normalize() };
  };
}

const camera = (list: Camera[], plik: string) => { const c = list.find((q) => q.plik === plik); if (!c) throw new Error(`${plik}: nie ma go w „zdjecia” ani w „zblizenia”.`); return c; };

export function locateCloseUps(list: Input['zblizenia'], spec: BikeSpec, fit: Pick<Fit, 'poses' | 'focal'>, sizes: V2[]) {
  const aim = aimer(spec, buildBike(spec));
  const long = Math.max(...fit.poses[0]!.size);
  return list.map((c, i) => {
    const points = c.pary.map(({ tam, czesc }): V3 => {
      const cam = camera(fit.poses, tam.plik);
      if (tam.z_mm !== undefined) { const q = onPlane(cam.pose, cam.focal, cam.size, tam.punkt, tam.z_mm / 1000); return [q[0], q[1], tam.z_mm / 1000]; }
      const hit = aim(cam, tam.punkt, czesc);
      if (!hit) throw new Error(`${tam.plik} [${tam.punkt.join(', ')}]: w tym miejscu na modelu nie ma części ${czesc}.`);
      return hit.point.toArray();
    });
    const size = sizes[i]!, r = locate(points, c.pary.map((p) => p.tu), size, (fit.focal * Math.max(...size)) / long);
    return { plik: c.plik, size, focal: r.focal, steer: 0, pose: r.pose, errors: r.errors, rms: Math.sqrt(r.errors.reduce((s, e) => s + e * e, 0) / r.errors.length) };
  });
}

/** Czy punkt leży w wielokącie albo bliżej jego brzegu niż `margin`. */
export function within(shape: readonly V2[], p: V2, margin: number): boolean {
  let inside = false, near = Infinity;
  shape.forEach((a, i) => {
    const b = shape[(i + 1) % shape.length]!, dx = b[0] - a[0], dy = b[1] - a[1];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < a[0] + ((p[1] - a[1]) / dy) * dx) inside = !inside;
    const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    near = Math.min(near, Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]));
  });
  return inside || near <= margin;
}

/** Siatka na powierzchni części, tuż nad nią, i położenie na obrazie. Z obrysem siatka jest gęstsza i powstaje tylko tam, gdzie jest napis. */
function patch(aim: ReturnType<typeof aimer>, cam: Camera | 'z góry', quad: readonly V2[], id: string, cut?: { outline: readonly V2[]; picture: readonly V2[] }) {
  const at = unitTo(quad), onPicture = cut && unitTo(cut.picture), dense = cut ? 90 : 36, len = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const w = len(quad[0]!, quad[1]!) + len(quad[3]!, quad[2]!), h = len(quad[0]!, quad[3]!) + len(quad[1]!, quad[2]!);
  const nx = Math.round(THREE.MathUtils.clamp(dense * Math.sqrt(w / h), 12, cut ? 220 : 110)), ny = Math.round(THREE.MathUtils.clamp(dense * Math.sqrt(h / w), 12, cut ? 220 : 110));
  const margin = cut ? 1.5 * Math.max(len(cut.picture[0]!, cut.picture[1]!) / nx, len(cut.picture[0]!, cut.picture[3]!) / ny) : 0;
  let asked = 0;
  const hits = Array.from({ length: (nx + 1) * (ny + 1) }, (_, k) => {
    const u = (k % (nx + 1)) / nx, v = Math.floor(k / (nx + 1)) / ny;
    if (cut && !within(cut.outline, onPicture!(u, v), margin)) return undefined;
    asked++;
    return aim(cam, at(u, v), id);
  });
  const edge: number[] = [];
  hits.forEach((a, k) => { const b = hits[k + 1]; if (a && b && (k + 1) % (nx + 1)) edge.push(a.point.distanceTo(b.point)); });
  edge.sort((a, b) => a - b);
  // Dłuższy bok oznacza przeskok między częściami, na przykład z boku opony na klocek bieżnika.
  const limit = Math.max(0.003, edge[Math.floor(edge.length / 2)]! * 5);
  const index: number[] = [], ids = new Map<number, number>(), position: number[] = [], normal: number[] = [], uv: number[] = [];
  const vertex = (k: number) => {
    let i = ids.get(k);
    if (i === undefined) { const q = hits[k]!; ids.set(k, (i = ids.size)); position.push(...q.point.clone().addScaledVector(q.normal, cut ? 0.0008 : 0.0005).toArray()); normal.push(...q.normal.toArray()); uv.push((k % (nx + 1)) / nx, Math.floor(k / (nx + 1)) / ny); }
    return i;
  };
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const a = y * (nx + 1) + x, b = a + 1, c = a + nx + 1, d = c + 1;
    for (const t of [[a, c, b], [b, c, d]]) {
      const p = t.map((k) => hits[k]);
      if (p.every((q) => q) && p.every((q, i) => q!.point.distanceTo(p[(i + 1) % 3]!.point) < limit)) index.push(...t.map(vertex));
    }
  }
  return { position, normal, uv, index, full: hits.filter(Boolean).length / asked };
}

const picture = (n: Input['naklejki'][number]) => {
  if (n.obraz) return n.obraz;
  if ('z_gory' in n.miejsce) throw new Error(`Napis ${n.nazwa}: przy „z_gory” trzeba podać „obraz”.`);
  return n.miejsce;
};

/** Prostuje wycinek zdjęcia i zamienia tło napisu na przezroczystość. */
async function bake(page: Page, n: Input['naklejki'][number]) {
  const quad = picture(n).rogi, len = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const w = Math.max(len(quad[0], quad[1]), len(quad[3], quad[2])), h = Math.max(len(quad[0], quad[3]), len(quad[1], quad[2]));
  const k = Math.min(6, 1024 / Math.max(w, h)), W = Math.max(8, Math.round(w * k)), H = Math.max(8, Math.round(h * k));
  const webp = await page.evaluate(({ file, W, H, quad, way, mask, outline, letters }) => {
    if (letters) {
      const c = document.createElement('canvas'), k = 1024 / W; c.width = 1024; c.height = Math.max(16, Math.round(H * k));
      const g = c.getContext('2d')!; g.fillStyle = letters.kolor; g.beginPath();
      for (const shape of letters.ksztalty) { shape.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * c.width, y * c.height)); g.closePath(); }
      g.fill('evenodd');
      // Przezroczyste piksele też dostają kolor liter, żeby przy krawędzi nie było ciemnej obwódki.
      const d = g.getImageData(0, 0, c.width, c.height), rgb = [1, 3, 5].map((i) => parseInt(letters.kolor.slice(i, i + 2), 16));
      for (let i = 0; i < d.data.length; i += 4) { const a = d.data[i + 3]!; d.data.set([...rgb, Math.max(1, a)], i); }
      g.putImageData(d, 0, 0);
      return c.toDataURL('image/webp', 0.9).split(',')[1]!;
    }
    const img = globalThis.__zdjecia![file]!;
    // Współrzędne liczy przeglądarka. Przesłanie miliona punktów trwałoby dłużej niż cała reszta.
    const at = (new Function(`return ${way}`)() as typeof unitTo)(quad), xs = quad.map((q) => q[0]), ys = quad.map((q) => q[1]);
    // Powiększony wycinek wygładza krawędzie liter przed progiem przezroczystości.
    const S = 4, x0 = Math.floor(Math.min(...xs)) - 2, y0 = Math.floor(Math.min(...ys)) - 2, cw = Math.ceil(Math.max(...xs)) + 2 - x0, ch = Math.ceil(Math.max(...ys)) + 2 - y0;
    const big = new OffscreenCanvas(cw * S, ch * S), bg = big.getContext('2d')!; bg.imageSmoothingQuality = 'high'; bg.drawImage(img, x0, y0, cw, ch, 0, 0, cw * S, ch * S);
    const px = bg.getImageData(0, 0, cw * S, ch * S).data;
    const cut = new OffscreenCanvas(cw * S, ch * S), cg = cut.getContext('2d')!;
    if (outline) { cg.beginPath(); outline.forEach(([x, y], i) => cg[i ? 'lineTo' : 'moveTo']((x - x0) * S, (y - y0) * S)); cg.closePath(); cg.fill(); } else cg.fillRect(0, 0, cw * S, ch * S);
    const shape = cg.getImageData(0, 0, cw * S, ch * S).data;
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const og = out.getContext('2d')!, img2 = og.createImageData(W, H);
    const solid = mask?.kolor ? [1, 3, 5].map((i) => parseInt(mask.kolor!.slice(i, i + 2), 16)) : null;
    const read = (d: Uint8ClampedArray, k: number, tx: number, ty: number) => (d[k]! * (1 - tx) + d[k + 4]! * tx) * (1 - ty) + (d[k + cw * S * 4]! * (1 - tx) + d[k + cw * S * 4 + 4]! * tx) * ty;
    for (let i = 0; i < W * H; i++) {
      const o = at(((i % W) + 0.5) / W, (Math.floor(i / W) + 0.5) / H), x = (o[0] - x0) * S - 0.5, y = (o[1] - y0) * S - 0.5, fx = Math.floor(x), fy = Math.floor(y), tx = x - fx, ty = y - fy, at4 = (fy * cw * S + fx) * 4;
      let a = read(shape, at4 + 3, tx, ty) / 255;
      const r = read(px, at4, tx, ty), g = read(px, at4 + 1, tx, ty), b = read(px, at4 + 2, tx, ty);
      if (mask) { const v = mask.wg === 'zoltosc' ? Math.min(r, g) - b : 0.3 * r + 0.59 * g + 0.11 * b; const t = Math.min(1, Math.max(0, (v - mask.od) / (mask.do - mask.od))); a *= t * t * (3 - 2 * t); }
      img2.data[i * 4] = solid ? solid[0]! : r; img2.data[i * 4 + 1] = solid ? solid[1]! : g; img2.data[i * 4 + 2] = solid ? solid[2]! : b; img2.data[i * 4 + 3] = a * 255;
    }
    og.putImageData(img2, 0, 0);
    return out.toDataURL('image/webp', 0.9).split(',')[1]!;
  }, { file: picture(n).plik, W, H, quad, way: unitTo.toString(), mask: n.maska, outline: n.obrys, letters: n.litery });
  return new Uint8Array(Buffer.from(webp, 'base64'));
}

/** Przygotowanie obrazów nie zależy od kształtu roweru, więc przeglądarka robi je, zanim będzie gotowe dopasowanie. */
export async function startPictures(list: Input['naklejki'], page: Page, photo: (plik: string) => Promise<unknown>) {
  await Promise.all(list.map((n) => !n.litery && photo(picture(n).plik)));
  return list.map((n) => { const image = bake(page, n); image.catch(() => {}); return image; });
}

export async function makeDecals(list: Input['naklejki'], spec: BikeSpec, cameras: Camera[], images: Promise<Uint8Array>[]): Promise<Decal[]> {
  const bike = buildBike(spec), aim = aimer(spec, bike), out: Decal[] = [];
  for (const [i, n] of list.entries()) {
    const [cam, corners] = 'z_gory' in n.miejsce ? ['z góry' as const, n.miejsce.z_gory] : [camera(cameras, n.miejsce.plik), n.miejsce.rogi];
    const { full, ...geometry } = patch(aim, cam, corners, n.czesc, n.obrys && { outline: n.obrys, picture: picture(n).rogi });
    if (!geometry.index.length) throw new Error(`Napis ${n.nazwa} nie trafia w część ${n.czesc}.`);
    if (full < 0.8) console.warn(`Napis ${n.nazwa}: tylko ${Math.round(full * 100)}% leży na części ${n.czesc}.`);
    const image = await images[i]!;
    out.push({ part: n.czesc, name: n.nazwa, image, ...geometry });
    if (n.druga_strona) out.push({
      part: n.czesc, name: n.nazwa, image,
      position: geometry.position.map((v, i) => (i % 3 === 2 ? -v : v)), normal: geometry.normal.map((v, i) => (i % 3 === 2 ? -v : v)),
      uv: geometry.uv.map((v, i) => (i % 2 ? v : 1 - v)), index: geometry.index.flatMap((_, i) => (i % 3 ? [] : [geometry.index[i]!, geometry.index[i + 2]!, geometry.index[i + 1]!])),
    });
    const from = bike.anchors[n.czesc.split('_')[0]!];
    for (const k of n.kopie) {
      const to = bike.anchors[k.czesc.split('_')[0]!];
      if (!from || !to) throw new Error(`Napis ${n.nazwa}: kopia działa tylko między kołami.`);
      const m = new THREE.Matrix4().makeTranslation(...to).multiply(new THREE.Matrix4().makeRotationZ((k.obrot * Math.PI) / 180)).multiply(new THREE.Matrix4().makeTranslation(-from[0], -from[1], -from[2]));
      const turn = (l: number[], dir: boolean) => l.flatMap((_, i) => { if (i % 3) return []; const q = new THREE.Vector3(l[i], l[i + 1], l[i + 2]); return (dir ? q.transformDirection(m) : q.applyMatrix4(m)).toArray(); });
      out.push({ ...geometry, part: k.czesc, name: n.nazwa, image, position: turn(geometry.position, false), normal: turn(geometry.normal, true) });
    }
  }
  return out;
}
