import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type P = [number, number, number];
export type P2 = [number, number];
export const v = (p: P) => new THREE.Vector3(...p);
export const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: P, k: number): P => [a[0] * k, a[1] * k, a[2] * k];
export const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mirror = (p: P): P => [p[0], p[1], -p[2]];
export const rad = (d: number) => (d * Math.PI) / 180;

/** Kształt uproszczony do rzutu bocznego (fallback 2D). */
export type Outline =
  | { t: 'poly'; p: P2[]; z: number }
  | { t: 'ring'; c: P2; r: number; w: number; z: number }
  | { t: 'line'; p: P2[]; w: number; z: number };
export interface Piece { geometry: THREE.BufferGeometry; outline: Outline[] }

function clean(g: THREE.BufferGeometry, crease = 38): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  // toCreasedNormals łączy wierzchołki z dokładnością 0,01, więc liczymy w milimetrach.
  const flat = toCreasedNormals((g.index ? g.toNonIndexed() : g).scale(1000, 1000, 1000), rad(crease)).scale(0.001, 0.001, 0.001);
  return mergeVertices(flat, 1e-5);
}

function hull(points: P2[]): P2[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: P2[]) => {
    const h: P2[] = [];
    for (const p of list) {
      while (h.length > 1 && cross(h[h.length - 2]!, h[h.length - 1]!, p) <= 1e-9) h.pop();
      h.push(p);
    }
    return h.slice(0, -1);
  };
  return [...half(pts), ...half(pts.reverse())];
}
export function hullOutline(g: THREE.BufferGeometry): Outline {
  const a = g.getAttribute('position');
  const pts: P2[] = [];
  let z = 0;
  for (let i = 0; i < a.count; i++) { pts.push([a.getX(i), a.getY(i)]); z += a.getZ(i); }
  return { t: 'poly', p: hull(pts), z: z / a.count };
}

export interface Station { p: P; rx: number; ry?: number }
interface LoftOptions { seg?: number; exp?: number; up?: P; samples?: number; crease?: number; smooth?: boolean }

/** Rura o zmiennym, superelipytycznym przekroju. `ry` to promień w kierunku `up`, `rx` w bok. */
export function loft(stations: Station[], { seg = 18, exp = 2, up = [0, 0, 1], samples, crease = 38, smooth = false }: LoftOptions = {}): Piece {
  let list = stations.map((s) => ({ p: v(s.p), rx: s.rx, ry: s.ry ?? s.rx }));
  if (samples && stations.length > 2) {
    const curve = new THREE.CatmullRomCurve3(list.map((s) => s.p), false, 'centripetal');
    const n = list.length - 1, src = list;
    /** Grubość prowadzona gładko przez kolejne przekroje. Bez tego rura o wielu przekrojach faluje. */
    const flow = (k: number, t: number, r: 'rx' | 'ry') => {
      const q = [k - 1, k, k + 1, k + 2].map((i) => src[THREE.MathUtils.clamp(i, 0, n)]![r]) as [number, number, number, number];
      return q[1] + 0.5 * t * (q[2] - q[0] + t * (2 * q[0] - 5 * q[1] + 4 * q[2] - q[3] + t * (3 * (q[1] - q[2]) + q[3] - q[0])));
    };
    list = Array.from({ length: samples + 1 }, (_, i) => {
      const f = (i / samples) * n;
      const k = Math.min(Math.floor(f), n - 1);
      const t = f - k;
      if (smooth) return { p: curve.getPoint(i / samples), rx: flow(k, t, 'rx'), ry: flow(k, t, 'ry') };
      const s = t * t * (3 - 2 * t);
      return { p: curve.getPoint(i / samples), rx: THREE.MathUtils.lerp(list[k]!.rx, list[k + 1]!.rx, s), ry: THREE.MathUtils.lerp(list[k]!.ry, list[k + 1]!.ry, s) };
    });
  }
  const pos: number[] = [];
  const idx: number[] = [];
  const upV = v(up);
  const outlineA: P2[] = [];
  const outlineB: P2[] = [];
  const sp = (c: number) => Math.sign(c) * Math.abs(c) ** (2 / exp);
  let prevSide: THREE.Vector3 | null = null;
  list.forEach((s, i) => {
    const t = new THREE.Vector3().subVectors(list[Math.min(i + 1, list.length - 1)]!.p, list[Math.max(i - 1, 0)]!.p).normalize();
    let side = new THREE.Vector3().crossVectors(t, upV);
    if (side.lengthSq() < 1e-4) side = prevSide ? prevSide.clone() : new THREE.Vector3().crossVectors(t, new THREE.Vector3(0.3, 1, 0.1));
    side.normalize();
    if (prevSide && side.dot(prevSide) < 0) side.negate();
    prevSide = side.clone();
    const n = new THREE.Vector3().crossVectors(side, t).normalize();
    let hi = -Infinity;
    const flat = new THREE.Vector2(-t.y, t.x);
    if (flat.lengthSq() < 1e-6) flat.set(0, 1);
    flat.normalize();
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const q = s.p.clone().addScaledVector(side, s.rx * sp(Math.cos(a))).addScaledVector(n, s.ry * sp(Math.sin(a)));
      pos.push(q.x, q.y, q.z);
      hi = Math.max(hi, (q.x - s.p.x) * flat.x + (q.y - s.p.y) * flat.y);
    }
    outlineA.push([s.p.x + flat.x * hi, s.p.y + flat.y * hi]);
    outlineB.push([s.p.x - flat.x * hi, s.p.y - flat.y * hi]);
  });
  for (let i = 0; i < list.length - 1; i++)
    for (let j = 0; j < seg; j++) {
      const a = i * seg + j, b = i * seg + ((j + 1) % seg), c = a + seg, d = b + seg;
      idx.push(a, c, b, b, c, d);
    }
  for (const end of [0, list.length - 1]) {
    const c = pos.length / 3;
    pos.push(...list[end]!.p.toArray());
    for (let j = 0; j < seg; j++) {
      const a = end * seg + j, b = end * seg + ((j + 1) % seg);
      if (end === 0) idx.push(c, a, b); else idx.push(c, b, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  // Kierunek ścian zależy od układu przekroju, więc sprawdzamy objętość.
  if (signedVolume(g) < 0) { const ix = g.index!.array as Uint16Array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1]!, ix[i]!]; }
  const mz = list.reduce((s, x) => s + x.p.z, 0) / list.length;
  return { geometry: clean(g, crease), outline: [{ t: 'poly', p: [...outlineA, ...outlineB.reverse()], z: mz }] };
}

function signedVolume(g: THREE.BufferGeometry) {
  const a = g.getAttribute('position'), ix = g.index!;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  let s = 0;
  for (let i = 0; i < ix.count; i += 3) {
    A.fromBufferAttribute(a, ix.getX(i)); B.fromBufferAttribute(a, ix.getX(i + 1)); C.fromBufferAttribute(a, ix.getX(i + 2));
    s += A.dot(B.cross(C));
  }
  return s;
}

export const tube = (pts: P[], r: number, o: LoftOptions = {}) => loft(pts.map((p) => ({ p, rx: r })), { seg: 10, samples: pts.length > 2 ? pts.length * 5 : undefined, ...o });
export const cyl = (a: P, b: P, r: number, r2 = r, seg = 20) => loft([{ p: a, rx: r }, { p: b, rx: r2 }], { seg });

/** Bryła obrotowa. Profil to pary [promień, położenie wzdłuż osi]. */
export function lathe(profile: P2[], origin: P, axis: P = [0, 0, 1], seg = 48, crease = 32): Piece {
  const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(Math.max(r, 0), h)), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v(axis).normalize()));
  g.translate(...origin);
  g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-6);
  if (signedVolume(m) < 0) { const ix = m.index!.array; for (let i = 0; i < ix.length; i += 3) { const k = ix[i]!; ix[i] = ix[i + 1]!; ix[i + 1] = k; } }
  const out = clean(m, crease);
  const rs = profile.map((p) => p[0]);
  const flat = Math.abs(axis[2]) > 0.95;
  const hi = Math.max(...rs), lo = Math.min(...rs);
  return { geometry: out, outline: [flat ? { t: 'ring', c: [origin[0], origin[1]], r: (hi + lo) / 2, w: hi - lo, z: origin[2] } : hullOutline(out)] };
}

export function box(c: P, size: P, { rot = [0, 0, 0], r = 0.002 }: { rot?: P; r?: number } = {}): Piece {
  const g = new RoundedBoxGeometry(...size, 2, Math.min(r, Math.min(...size) / 2.05));
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
  g.translate(...c);
  g.deleteAttribute('uv');
  const m = mergeVertices(g, 1e-5);
  return { geometry: m, outline: [hullOutline(m)] };
}

/** Płaski kształt w płaszczyźnie XY, wyciągnięty wzdłuż Z. */
export function plate(shape: THREE.Shape, c: P, depth: number, { rotZ = 0, bevel = 0, curveSegments = 10 } = {}): Piece {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments });
  g.translate(0, 0, -depth / 2);
  g.rotateZ(rotZ);
  g.translate(...c);
  g.deleteAttribute('normal');
  const m = clean(g);
  return { geometry: m, outline: [hullOutline(m)] };
}

export const circlePath = (x: number, y: number, r: number) => { const p = new THREE.Path(); p.absarc(x, y, r, 0, Math.PI * 2, true); return p; };

/** Zębatka z wycięciami. */
export function gear(teeth: number, pitchR: number, innerR: number, windows: { n: number; r0: number; r1: number; fill: number } | null = null): THREE.Shape {
  const s = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pt = (f: number, r: number): [number, number] => [Math.cos(a + f * step) * r, Math.sin(a + f * step) * r];
    if (i === 0) s.moveTo(...pt(-0.5, pitchR - 0.0035));
    s.lineTo(...pt(-0.25, pitchR - 0.0025));
    s.lineTo(...pt(-0.1, pitchR + 0.0038));
    s.lineTo(...pt(0.1, pitchR + 0.0038));
    s.lineTo(...pt(0.25, pitchR - 0.0025));
    s.lineTo(...pt(0.5, pitchR - 0.0035));
  }
  s.closePath();
  if (innerR > 0) s.holes.push(circlePath(0, 0, innerR));
  if (windows) for (let i = 0; i < windows.n; i++) {
    const a0 = (i / windows.n) * Math.PI * 2 + ((1 - windows.fill) * Math.PI) / windows.n;
    const a1 = ((i + 1) / windows.n) * Math.PI * 2 - ((1 - windows.fill) * Math.PI) / windows.n;
    const h = new THREE.Path();
    h.absarc(0, 0, windows.r1, a0, a1, false);
    h.absarc(0, 0, windows.r0, a1, a0, true);
    h.closePath();
    s.holes.push(h);
  }
  return s;
}

/** Kapsuła o dwóch promieniach między punktami (ogniwa, wózek przerzutki). */
export function capsule(a: P2, b: P2, ra: number, rb = ra, waist = 1): THREE.Shape {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const s = new THREE.Shape();
  s.absarc(a[0], a[1], ra, ang + Math.PI / 2, ang + (3 * Math.PI) / 2, false);
  if (waist < 1) {
    const m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const w = ((ra + rb) / 2) * waist;
    s.lineTo(m[0] + Math.cos(ang - Math.PI / 2) * w, m[1] + Math.sin(ang - Math.PI / 2) * w);
  }
  s.absarc(b[0], b[1], rb, ang - Math.PI / 2, ang + Math.PI / 2, false);
  if (waist < 1) {
    const m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const w = ((ra + rb) / 2) * waist;
    s.lineTo(m[0] + Math.cos(ang + Math.PI / 2) * w, m[1] + Math.sin(ang + Math.PI / 2) * w);
  }
  s.closePath();
  return s;
}

/** Zamknięta pętla łańcucha wokół kół o zadanym zwrocie (+1 to przeciwnie do ruchu wskazówek). */
export function beltPath(wheels: { c: P2; r: number; s: 1 | -1 }[]): P2[] {
  const n = wheels.length;
  const tangents = wheels.map((a, i) => {
    const b = wheels[(i + 1) % n]!;
    const D: P2 = [b.c[0] - a.c[0], b.c[1] - a.c[1]];
    const k = b.r * b.s - a.r * a.s;
    const th = Math.atan2(D[1], D[0]) - Math.asin(k / Math.hypot(...D));
    const m: P2 = [Math.sin(th), -Math.cos(th)];
    return { from: [a.c[0] + m[0] * a.r * a.s, a.c[1] + m[1] * a.r * a.s] as P2, to: [b.c[0] + m[0] * b.r * b.s, b.c[1] + m[1] * b.r * b.s] as P2 };
  });
  const out: P2[] = [];
  for (let i = 0; i < n; i++) {
    const w = wheels[i]!;
    const start = tangents[(i + n - 1) % n]!.to;
    const end = tangents[i]!.from;
    const a0 = Math.atan2(start[1] - w.c[1], start[0] - w.c[0]);
    let da = Math.atan2(end[1] - w.c[1], end[0] - w.c[0]) - a0;
    while (da * w.s < 0) da += w.s * Math.PI * 2;
    while (Math.abs(da) > Math.PI * 2) da -= w.s * Math.PI * 2;
    const steps = Math.max(2, Math.ceil(Math.abs(da) * 16));
    for (let k = 0; k <= steps; k++) out.push([w.c[0] + Math.cos(a0 + (da * k) / steps) * w.r, w.c[1] + Math.sin(a0 + (da * k) / steps) * w.r]);
  }
  return out;
}

export function resampleLoop(path: P2[], pitch: number): P2[] {
  const pts = [...path, path[0]!];
  const len = pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1]), 0);
  const count = Math.round(len / pitch / 2) * 2;
  const step = len / count;
  const out: P2[] = [];
  let acc = 0, next = 0;
  for (let i = 1; i < pts.length && out.length < count; i++) {
    const a = pts[i - 1]!, b = pts[i]!;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (next <= acc + d && out.length < count) {
      const t = d ? (next - acc) / d : 0;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      next += step;
    }
    acc += d;
  }
  return out;
}
