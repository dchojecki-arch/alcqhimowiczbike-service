/**
 * Dopasowanie wymiarów roweru i położenia aparatu do punktów wskazanych na zdjęciach.
 * Układ roweru jak w modelach: +X przód, +Y góra, +Z strona napędu, metry.
 * Kształt roweru jest wspólny dla wszystkich zdjęć, a każde zdjęcie ma własne położenie aparatu.
 */
import type { BikeSpec } from '../models/bike';

export type V3 = [number, number, number];
export type V2 = [number, number];
export const POINTS = ['os_przod_l', 'os_przod_p', 'os_tyl_l', 'os_tyl_p', 'korba_l', 'korba_p', 'glowka_gora', 'glowka_dol', 'podsiodlowa_gora', 'rura_gorna_tyl', 'siodlo_przod', 'siodlo_tyl', 'kierownica_l', 'kierownica_p'] as const;
export type PointName = (typeof POINTS)[number];
export interface PhotoMarks { plik: string; punkty: Partial<Record<PointName, V2>>; opona_przod?: V2[]; opona_tyl?: V2[] }

/** Wymiary szukane, z typowym rozrzutem. Rozrzut pilnuje, żeby punkt niewidoczny na zdjęciach nie uciekł w nierealną wartość. */
const SHAPE = { bb: 0.02, cs: 0.02, reach: 0.05, stack: 0.06, ha: 2.5, sa: 2.5, ht: 0.05, rake: 0.01, seatTube: 0.08, topTubeDrop: 0.04, saddleHeight: 0.1, saddleShift: 0.025, saddleLength: 0.02, stem: 0.04, stemHeight: 0.04, barWidth: 0.08 } as const;
export type ShapeKey = keyof typeof SHAPE;
const KEYS = Object.keys(SHAPE) as ShapeKey[];
export type Shape = Record<ShapeKey, number>;

const rad = (d: number) => (d * Math.PI) / 180;
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const BAR_END: Record<Exclude<BikeSpec['bar'], 'flat'>, V3> = { riser: [-0.042, 0.026, 0], swept: [-0.19, 0.065, 0], drop: [-0.04, -0.128, 0] };

/** Te same wzory co w scripts/models/bike.ts, ograniczone do punktów widocznych na zdjęciach. Skręt kierownicy w stopniach. */
export function geometry(s: Shape, base: BikeSpec, steer = 0) {
  const R = base.R;
  const up: V3 = [-Math.cos(rad(s.ha)), Math.sin(rad(s.ha)), 0];
  const fwd: V3 = [Math.sin(rad(s.ha)), Math.cos(rad(s.ha)), 0];
  const rear: V3 = [-Math.sqrt(Math.max(1e-6, s.cs ** 2 - (R - s.bb) ** 2)), R, 0];
  const htTop: V3 = [s.reach, s.bb + s.stack, 0];
  const L = (htTop[1] + Math.cos(rad(s.ha)) * s.rake - R) / Math.sin(rad(s.ha));
  const front = add(add(htTop, mul(up, -L)), mul(fwd, s.rake));
  const seat = (d: number): V3 => [-Math.cos(rad(s.sa)) * d, s.bb + Math.sin(rad(s.sa)) * d, 0];
  const c = Math.cos(rad(steer)), n = Math.sin(rad(steer));
  /** Obrót skręconego przodu wokół osi główki ramy. */
  const turn = (p: V3): V3 => {
    const v = add(p, mul(htTop, -1));
    const d = v[0] * up[0] + v[1] * up[1];
    const x: V3 = [up[1] * v[2], -up[0] * v[2], up[0] * v[1] - up[1] * v[0]];
    return add(htTop, add(add(mul(v, c), mul(x, n)), mul(up, d * (1 - c))));
  };
  const legZ = base.fork === 'suspension' ? 0.071 : 0.057;
  const clamp = add(add(add(htTop, mul(up, s.stemHeight)), mul(fwd, s.stem)), base.bar === 'flat' ? [-(base.barSweep ?? 0.012), 0, 0] : BAR_END[base.bar]);
  const saddle = add(seat(s.saddleHeight - 0.055), [0.012 + s.saddleShift, 0.048, 0]);
  const at = (p: V3, z: number): V3 => [p[0], p[1], z];
  const points: Record<PointName, V3> = {
    os_przod_l: turn(at(front, -legZ - 0.008)), os_przod_p: turn(at(front, legZ + 0.008)), os_tyl_l: at(rear, -0.076), os_tyl_p: at(rear, 0.076),
    korba_l: [0, s.bb, -0.066], korba_p: [0, s.bb, 0.066], glowka_gora: htTop, glowka_dol: add(htTop, mul(up, -s.ht)),
    podsiodlowa_gora: seat(s.seatTube), rura_gorna_tyl: seat(s.seatTube - s.topTubeDrop),
    siodlo_przod: add(saddle, [0.507 * s.saddleLength, -0.026, 0]), siodlo_tyl: add(saddle, [-0.493 * s.saddleLength, -0.004, 0]),
    kierownica_l: turn(at(clamp, -s.barWidth / 2)), kierownica_p: turn(at(clamp, s.barWidth / 2)),
  };
  const w = base.tireW / 2;
  const ring = (centre: V3, f: (p: V3) => V3) => Array.from({ length: 72 }, (_, i) => f([centre[0] + Math.cos((i * Math.PI) / 36) * (R - w), centre[1] + Math.sin((i * Math.PI) / 36) * (R - w), 0]));
  return { points, opona_przod: ring(front, turn), opona_tyl: ring(rear, (p) => p), front, rear };
}

/** Aparat: [obrót, pochylenie, przechył] w radianach i położenie środka roweru przed obiektywem. */
export type Pose = [number, number, number, number, number, number];
/** Typowy skręt kierownicy na zdjęciu, w stopniach. */
const STEER = 15;
export const PIVOT: V3 = [0.1, 0.5, 0];
export function cameraMatrix(p: Pose) {
  const [a, b, r] = p;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cr = Math.cos(r), sr = Math.sin(r);
  const m = [[ca, 0, -sa], [-sb * sa, cb, -sb * ca], [cb * sa, sb, cb * ca]] as [V3, V3, V3];
  return [[0, 1, 2].map((i) => cr * m[0][i]! - sr * m[1][i]!), [0, 1, 2].map((i) => sr * m[0][i]! + cr * m[1][i]!), m[2]] as [V3, V3, V3];
}
/** Zwraca piksel i głębokość. Oś Z kamery jest skierowana do aparatu, tak jak w three.js. */
export function projector(p: Pose, f: number, size: V2) {
  const m = cameraMatrix(p);
  return (v: V3): V3 => {
    const q = add(v, mul(PIVOT, -1));
    const x = m[0][0] * q[0] + m[0][1] * q[1] + m[0][2] * q[2] + p[3], y = m[1][0] * q[0] + m[1][1] * q[1] + m[1][2] * q[2] + p[4];
    const d = Math.max(0.05, p[5] - (m[2][0] * q[0] + m[2][1] * q[1] + m[2][2] * q[2]));
    return [size[0] / 2 + (f * x) / d, size[1] / 2 - (f * y) / d, d];
  };
}

/** Promień z aparatu przez dany piksel. Kierunek nie jest znormalizowany: jego długość w głąb wynosi 1. */
export function rayThrough(p: Pose, f: number, size: V2, px: V2): { eye: V3; dir: V3 } {
  const m = cameraMatrix(p);
  const ray = [0, 1, 2].map((i) => (m[0][i]! * (px[0] - size[0] / 2)) / f - (m[1][i]! * (px[1] - size[1] / 2)) / f - m[2][i]!) as V3;
  const eye = [0, 1, 2].map((i) => PIVOT[i]! - m[0][i]! * p[3] - m[1][i]! * p[4] + m[2][i]! * p[5]) as V3;
  return { eye, dir: ray };
}

/** Punkt roweru w płaszczyźnie z = const, który widać w danym pikselu. Trzecia liczba to metry na piksel. */
export function onPlane(p: Pose, f: number, size: V2, px: V2, z = 0): V3 {
  const { eye, dir: ray } = rayThrough(p, f, size, px);
  const t = (z - eye[2]) / ray[2];
  return [eye[0] + ray[0] * t, eye[1] + ray[1] * t, t / f];
}

interface Residual { photo: string; name: string; e: number[] }
function residuals(g: ReturnType<typeof geometry>, photo: PhotoMarks, pose: Pose, f: number, size: V2, base: BikeSpec): Residual[] {
  const pr = projector(pose, f, size);
  const out: Residual[] = [];
  for (const [name, px] of Object.entries(photo.punkty) as [PointName, V2][]) { const q = pr(g.points[name]); out.push({ photo: photo.plik, name, e: [q[0] - px[0], q[1] - px[1]] }); }
  for (const key of ['opona_przod', 'opona_tyl'] as const) {
    const marks = photo[key];
    if (!marks?.length) continue;
    const ring = g[key].map(pr);
    marks.forEach((px, i) => {
      let best = Infinity, depth = 1, inside = false;
      ring.forEach((a, k) => {
        const b = ring[(k + 1) % ring.length]!;
        const dx = b[0] - a[0], dy = b[1] - a[1];
        if (a[1] > px[1] !== b[1] > px[1] && px[0] < a[0] + (dx * (px[1] - a[1])) / dy) inside = !inside;
        const t = Math.min(1, Math.max(0, ((px[0] - a[0]) * dx + (px[1] - a[1]) * dy) / (dx * dx + dy * dy + 1e-9)));
        const d = Math.hypot(a[0] + dx * t - px[0], a[1] + dy * t - px[1]);
        if (d < best) { best = d; depth = a[2]; }
      });
      // Punkt leży na zewnętrznym brzegu opony, więc odległość od jej środka ma znak.
      out.push({ photo: photo.plik, name: `${key}[${i}]`, e: [(inside ? -best : best) - (f * base.tireW) / 2 / depth] });
    });
  }
  return out;
}

function solve(A: number[][], b: number[]) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]!]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(M[k]![i]!) > Math.abs(M[p]![i]!)) p = k;
    [M[i], M[p]] = [M[p]!, M[i]!];
    const d = M[i]![i]! || 1e-12;
    for (let k = i + 1; k < n; k++) { const q = M[k]![i]! / d; if (q) for (let j = i; j <= n; j++) M[k]![j]! -= q * M[i]![j]!; }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let v = M[i]![n]!; for (let j = i + 1; j < n; j++) v -= M[i]![j]! * x[j]!; x[i] = v / (M[i]![i]! || 1e-12); }
  return x;
}

/** Levenberg-Marquardt z pochodną numeryczną. Zadanie ma do kilkudziesięciu niewiadomych. */
function minimise(fn: (x: number[]) => number[], x0: number[], step: number[], iterations: number) {
  const cost = (r: number[]) => r.reduce((s, v) => s + v * v, 0);
  let x = x0, r = fn(x), c = cost(r), lambda = 1e-2, H: number[][] = [];
  for (let it = 0; it < iterations; it++) {
    const J = x.map((_, j) => { const y = x.slice(); y[j]! += step[j]!; const q = fn(y); return q.map((v, i) => (v - r[i]!) / step[j]!); });
    H = J.map((a) => J.map((b) => a.reduce((s, v, i) => s + v * b[i]!, 0)));
    const g = J.map((a) => -a.reduce((s, v, i) => s + v * r[i]!, 0));
    let ok = false;
    for (let t = 0; t < 8 && !ok; t++) {
      const dx = solve(H.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lambda) + 1e-9 : v))), g);
      const y = x.map((v, i) => v + dx[i]!), q = fn(y), k = cost(q);
      if (k < c) { ok = true; const gain = (c - k) / c; x = y; r = q; c = k; lambda = Math.max(1e-7, lambda / 5); if (gain < 1e-7) return { x, c, H }; } else lambda *= 6;
    }
    if (!ok) break;
  }
  return { x, c, H };
}

/** Położenie i ogniskowa aparatu dla zbliżenia, na którym widać znane już punkty roweru. */
export function locate(points: V3[], px: V2[], size: V2, focal0: number) {
  const k = Math.max(...size) / 1200;
  const fn = (x: number[]) => { const pr = projector(x as Pose, focal0 * Math.exp(x[6]!), size); return [...points.flatMap((p, i) => { const q = pr(p); return soft([q[0] - px[i]![0], q[1] - px[i]![1]], 15 * k); }), x[6]! * 4]; };
  const step = new Array<number>(7).fill(1e-4);
  let best: { x: number[]; c: number } | null = null;
  for (let a = 0; a < 12; a++) for (const pitch of [0.05, 0.6, 1.1]) for (const d of [0.9, 1.8]) {
    const r = minimise(fn, [(a * Math.PI) / 6, pitch, 0, 0, 0, d, 0], step, 60);
    if (!best || r.c < best.c) best = r;
  }
  const focal = focal0 * Math.exp(best!.x[6]!), pose = best!.x.slice(0, 6) as Pose, pr = projector(pose, focal, size);
  return { pose, focal, errors: points.map((p, i) => { const q = pr(p); return Math.hypot(q[0] - px[i]![0], q[1] - px[i]![1]); }) };
}

/** Punkt wskazany źle ma ograniczony wpływ na wynik (funkcja Hubera). */
const soft = (e: number[], k: number) => { const n = Math.hypot(...e); const w = n > k ? Math.sqrt(2 * k * n - k * k) / n : 1; return e.map((v) => v * w); };

export function fit(photos: PhotoMarks[], base: BikeSpec, sizes: V2 | V2[], focal0?: number) {
  const start: Shape = { bb: base.bb, cs: base.cs, reach: base.reach, stack: base.stack, ha: base.ha, sa: base.sa, ht: base.ht, rake: base.rake, seatTube: base.seatTube, topTubeDrop: base.topTubeDrop, saddleHeight: base.saddleHeight, saddleShift: base.saddleShift ?? 0, saddleLength: base.saddleLength ?? 0.28, stem: base.stem, stemHeight: base.stemHeight ?? 0.042, barWidth: base.barWidth };
  const g0 = geometry(start, base);
  /** Dokładność wskazania rośnie z rozdzielczością, a progi są dobrane dla zdjęcia o boku 1200 px. */
  const sizeOf = (i: number) => (Array.isArray(sizes[0]) ? sizes[i] : sizes) as V2;
  const side = (i: number) => Math.max(...sizeOf(i));
  const f0 = focal0 ?? side(0) * 0.85;
  const zoom = side(0) / 1200;
  const poseStep = [1e-4, 1e-4, 1e-4, 1e-4, 1e-4, 1e-4];
  const poses = photos.map((ph, i) => {
    const size = sizeOf(i), focal0 = (f0 * side(i)) / side(0);
    const n = Object.keys(ph.punkty).length;
    if (n < 5) throw new Error(`${ph.plik}: wskaż co najmniej 5 punktów, jest ${n}.`);
    let best: { x: number[]; c: number } | null = null;
    for (let a = 0; a < 12; a++) for (const pitch of [0.05, 0.5]) {
      const r = minimise((x) => residuals(g0, ph, x as Pose, focal0, size, base).flatMap((q) => soft(q.e, 30 * zoom)), [(a * Math.PI) / 6, pitch, 0, 0, 0, 3], poseStep, 40);
      if (!best || r.c < best.c) best = r;
    }
    return [...best!.x, 0];
  });
  const nS = KEYS.length;
  const unpack = (x: number[]) => ({ shape: Object.fromEntries(KEYS.map((k, i) => [k, start[k] + x[i]! * SHAPE[k]])) as Shape, focal: f0 * Math.exp(x[nS]!), pose: (i: number) => x.slice(nS + 1 + i * 7, nS + 7 + i * 7) as Pose, steer: (i: number) => x[nS + 7 + i * 7]! * STEER });
  const all = (x: number[]) => { const u = unpack(x); return photos.flatMap((ph, i) => residuals(geometry(u.shape, base, u.steer(i)), ph, u.pose(i), (u.focal * side(i)) / side(0), sizeOf(i), base)); };
  const sigma = 2 * zoom;
  const objective = (x: number[]) => [...all(x).flatMap((q) => soft(q.e, 4 * zoom).map((v) => v / sigma)), ...x.slice(0, nS), x[nS]! / 0.25, ...photos.map((_, i) => x[nS + 7 + i * 7]!)];
  const res = minimise(objective, [...new Array<number>(nS + 1).fill(0), ...poses.flat()], [...new Array<number>(nS + 1).fill(1e-4), ...photos.flatMap(() => [...poseStep, 1e-4])], 200);
  const u = unpack(res.x), r = all(res.x);
  const sd = (i: number) => Math.sqrt(Math.max(0, solve(res.H, res.x.map((_, j) => (i === j ? 1 : 0)))[i]!));
  const rms = (q: Residual[]) => Math.sqrt(q.reduce((s, v) => s + v.e.reduce((a, b) => a + b * b, 0), 0) / q.length);
  const g = geometry(u.shape, base);
  return {
    shape: u.shape, deviation: Object.fromEntries(KEYS.map((k, i) => [k, sd(i) * SHAPE[k]])) as Shape, focal: u.focal, poses: photos.map((ph, i) => ({ plik: ph.plik, size: sizeOf(i), focal: (u.focal * side(i)) / side(0), steer: u.steer(i), pose: u.pose(i).map((v, k) => (k < 3 ? Math.atan2(Math.sin(v), Math.cos(v)) : v)) as Pose })),
    wheelbase: g.front[0] - g.rear[0], rms: rms(r), perPhoto: photos.map((ph) => ({ plik: ph.plik, rms: rms(r.filter((q) => q.photo === ph.plik)) })),
    worst: r.map((q) => ({ photo: q.photo, name: q.name, px: Math.hypot(...q.e) })).sort((a, b) => b.px - a.px).slice(0, 8),
  };
}
export type Fit = ReturnType<typeof fit>;
