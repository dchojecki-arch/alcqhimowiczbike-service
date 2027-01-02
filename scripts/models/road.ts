/** Osprzęt roweru szosowego: kokpit z ukrytymi przewodami, siodło z wycięciem, korba z czterema ramionami i pedały z blokiem. */
import * as THREE from 'three';
import type { BikeBuilder } from './bike';
import { add, box, circlePath, cyl, gear, lathe, loft, mirror, plate, rad, tube, type P, type P2, type Station } from './geometry';

/** Mostek i kierownica w jednej linii, owijka, klamkomanetki. `head` to góra główki ramy, `C` środek kierownicy. */
export function integratedCockpit(b: BikeBuilder, head: P, C: P, barWidth: number) {
  const h = barWidth / 2, kx = (C[0] - head[0]) / 0.089, ky = (C[1] - head[1]) / 0.073;
  // Mostek: [górna krawędź, dolna krawędź, szerokość] w bocznym widoku, względem główki.
  const stem: [P2, P2, number][] = [
    [[-0.036, -0.014], [0.037, 0.008], 0.048], [[-0.041, 0.03], [0.036, 0.03], 0.047], [[-0.033, 0.056], [0.039, 0.041], 0.046], [[-0.012, 0.076], [0.048, 0.05], 0.044],
    [[0.018, 0.09], [0.06, 0.056], 0.042], [[0.06, 0.1], [0.078, 0.059], 0.046], [[0.092, 0.104], [0.098, 0.058], 0.058], [[0.116, 0.1], [0.116, 0.06], 0.06], [[0.127, 0.092], [0.126, 0.067], 0.054],
  ];
  b.add('stem', 'carbon', loft(stem.map(([t, u, w]): Station => ({ p: [head[0] + ((t[0] + u[0]) / 2) * kx, head[1] + ((t[1] + u[1]) / 2) * ky, 0], rx: Math.hypot(t[0] - u[0], t[1] - u[1]) / 2, ry: w / 2 })), { seg: 36, exp: 2.9, up: [0, 0, 1], samples: 72, smooth: true }));
  const at = (x: number, y: number, z: number, m: boolean): P => { const p = add(C, [x, y, z]); return m ? mirror(p) : p; };
  const curve = new THREE.CatmullRomCurve3(([[0.02, 0.006, 0], [0.018, 0.006, h * 0.3], [0.01, 0.007, h * 0.5], [0.007, 0.007, h * 0.74], [0.016, 0.006, h * 0.9], [0.04, 0.001, h * 0.985], [0.064, -0.014, h + 0.001], [0.07, -0.038, h + 0.001], [0.06, -0.066, h + 0.001], [0.026, -0.097, h + 0.001], [-0.006, -0.113, h], [-0.04, -0.128, h]] as P[]).map((p) => new THREE.Vector3(...add(C, p))), false, 'centripetal');
  for (const m of [false, true]) {
    const side = m ? 'front' : 'rear';
    const run = (a: number, z: number, n: number) => Array.from({ length: n + 1 }, (_, i) => { const t = a + ((z - a) * i) / n, p = curve.getPointAt(t).toArray() as P; return { t, p: m ? mirror(p) : p }; });
    // Górny chwyt jest spłaszczony, w łuku kierownica robi się okrągła.
    const wide = (t: number) => 0.0118 + 0.0095 * THREE.MathUtils.smoothstep(t, 0.06, 0.16) * (1 - THREE.MathUtils.smoothstep(t, 0.24, 0.4));
    b.add('handlebar', 'black', loft(run(0, 0.999, 60).map(({ t, p }) => ({ p, rx: t < 0.16 ? 0.0155 : wide(t) - 0.001, ry: 0.0118 })), { seg: 22, up: [0, 1, 0.02] }));
    b.add('grips', 'rubber', loft(run(0.17, 0.985, 200).map(({ t, p }, i) => { const step = ((i % 8) / 8) * 0.0011; return { p, rx: wide(t) + 0.0032 + step, ry: 0.0146 + step }; }), { seg: 22, up: [0, 0.707, 0.707], crease: 50 }));
    const end = run(0.985, 1, 1).map((q) => q.p) as [P, P];
    b.add('grips', 'plastic', cyl(end[0], end[1], 0.0152, 0.0135, 24));
    const e = (x: number, y: number, z = 0): P => at(x, y, h + 0.003 + z, m);
    const lid = `${side}_brake_lever`;
    // Głowa klamkomanetki pochyla się do środka, dźwignia wraca na zewnątrz ku dołowi.
    b.add(lid, 'rubber', loft(([
      [0.046, 0.0005, 0, 0.0155, 0.0158], [0.056, 0.002, 0, 0.0178, 0.0182], [0.07, 0.006, 0, 0.0195, 0.0205], [0.088, 0.013, -0.001, 0.0195, 0.0215], [0.108, 0.026, -0.005, 0.0185, 0.0215], [0.122, 0.044, -0.013, 0.0185, 0.0215],
      [0.13, 0.064, -0.022, 0.0195, 0.0205], [0.1325, 0.08, -0.028, 0.018, 0.0165], [0.1325, 0.0895, -0.031, 0.012, 0.0115], [0.132, 0.0935, -0.0325, 0.005, 0.005],
    ] as const).map(([x, y, q, d, w]): Station => ({ p: e(x, y, q), rx: w, ry: d })), { seg: 34, exp: 2.6, up: [0, 0, 1], samples: 72, smooth: true }));
    b.add(lid, 'carbon', loft(([[0.1475, 0.06, -0.023, 0.006, 0.0115], [0.1475, 0.04, -0.019, 0.0085, 0.0105], [0.1475, 0.014, -0.014, 0.0085, 0.0085], [0.149, -0.012, -0.009, 0.0068, 0.0078], [0.1535, -0.042, -0.004, 0.006, 0.0075], [0.16, -0.062, -0.001, 0.0065, 0.007], [0.1685, -0.0745, 0.001, 0.0065, 0.006], [0.173, -0.078, 0.001, 0.003, 0.003]] as const).map(([x, y, q, d, w]): Station => ({ p: e(x, y, q), rx: d, ry: w })), { seg: 20, exp: 2.6, up: [0, 0, 1], samples: 48, smooth: true }));
    b.add(lid, 'black', loft(([[0.1335, 0.03, -0.018, 0.0035, 0.004], [0.137, 0.006, -0.014, 0.0035, 0.004], [0.137, -0.01, -0.011, 0.005, 0.0045], [0.1355, -0.026, -0.008, 0.0125, 0.003], [0.137, -0.04, -0.006, 0.0135, 0.0025], [0.142, -0.053, -0.004, 0.01, 0.0025], [0.148, -0.063, -0.003, 0.0035, 0.002]] as const).map(([x, y, q, d, w]): Station => ({ p: e(x, y, q), rx: d, ry: w })), { seg: 16, exp: 3, up: [0, 0, 1], samples: 36, smooth: true }));
    b.add(lid, 'dark_steel', cyl(e(0.126, 0.022, -0.029), e(0.126, 0.022, 0.0125), 0.003, 0.003, 14));
    b.add('handlebar', 'plastic', ...[0, 0.009].map((d) => tube([at(0.002, -0.008, 0.062 + d, m), at(-0.018, -0.018, 0.046 + d, m), at(-0.042, -0.024, 0.026 + d * 0.5, m), at(-0.06, -0.03, 0.012, m)], 0.0024, { seg: 8 })));
  }
  const near = (x: number, y: number): P => add(C, [x, y, h + 0.003]);
  return { frontLever: mirror(near(0.045, 0)), rearLever: near(0.045, 0) };
}

/** Uchwyt licznika przed mostkiem, na wysięgniku z lewej strony. */
export function computerMount(b: BikeBuilder, C: P) {
  const at = (x: number, y: number, z: number) => add(C, [x, y, z]);
  b.add('display', 'plastic', lathe([[0.0162, -0.011], [0.021, -0.011], [0.021, 0.011], [0.0162, 0.011]], at(0.019, 0.006, -0.041), [0, 0, 1], 36), box(at(-0.006, 0.006, -0.041), [0.014, 0.016, 0.02], { r: 0.003 }),
    loft([{ p: at(0.036, 0.002, -0.043), rx: 0.0085, ry: 0.0065 }, { p: at(0.066, 0, -0.041), rx: 0.0085, ry: 0.0055 }, { p: at(0.083, 0, -0.03), rx: 0.0095, ry: 0.005 }, { p: at(0.092, 0, -0.012), rx: 0.012, ry: 0.005 }], { seg: 18, exp: 3, up: [0, 1, 0], samples: 24 }),
    lathe([[0, -0.005], [0.0165, -0.005], [0.0182, -0.003], [0.0182, 0.005], [0.0165, 0.0065], [0.0145, 0.0065], [0.0145, 0.003], [0, 0.003]], at(0.094, 0.001, 0), [0, 1, 0], 44));
  b.add('display', 'black', box(at(0.094, 0.005, 0), [0.008, 0.004, 0.027], { r: 0.001 }), box(at(0.094, 0.005, 0), [0.019, 0.003, 0.006], { r: 0.001 }));
}

/** Krótkie siodło z otworem. Położenie `top` jak w zwykłym siodle, pręty opierają się o `rails`. */
export function cutoutSaddle(b: BikeBuilder, top: P, rails: P, length: number) {
  // Wzdłuż siodła: [położenie, wysokość środka, połowa szerokości, opadanie brzegu, grubość brzegu].
  const rows: [number, number, number, number, number][] = [
    [0.497, -0.021, 0.008, -0.004, 0.006], [0.489, -0.0135, 0.0155, -0.006, 0.009], [0.46, -0.0095, 0.0195, -0.008, 0.012], [0.38, -0.0085, 0.021, -0.009, 0.0105], [0.26, -0.0095, 0.023, -0.01, 0.0085], [0.12, -0.0115, 0.032, -0.013, 0.008],
    [0, -0.0135, 0.047, -0.0175, 0.008], [-0.12, -0.0135, 0.063, -0.0235, 0.008], [-0.22, -0.0125, 0.07, -0.024, 0.008], [-0.33, -0.0105, 0.067, -0.0155, 0.008], [-0.42, -0.0075, 0.054, -0.0075, 0.008], [-0.468, -0.006, 0.037, -0.004, 0.007], [-0.483, -0.0075, 0.02, -0.002, 0.004],
  ];
  const curve = (k: number) => (t: number) => {
    let i = rows.findIndex((r) => r[0] <= t); if (i < 1) i = i < 0 ? rows.length - 1 : 1;
    const a = rows[i - 1]!, c = rows[i]!, q = (t - a[0]) / (c[0] - a[0]), p = rows[i - 2] ?? a, n = rows[i + 1] ?? c;
    return a[k]! + 0.5 * q * (c[k]! - p[k]! + q * (2 * p[k]! - 5 * a[k]! + 4 * c[k]! - n[k]! + q * (3 * (a[k]! - c[k]!) + n[k]! - p[k]!)));
  };
  const [height, half, fall, thick] = [1, 2, 3, 4].map(curve) as [(t: number) => number, (t: number) => number, (t: number) => number, (t: number) => number];
  const from = 0.3, to = -0.14, slot = (t: number) => (t >= from || t <= to ? 0 : 0.0098 * Math.sin((Math.PI * (from - t)) / (from - to)) ** 0.45);
  const N = 84, M = 14, pos: number[] = [], idx: number[] = [];
  // Każda połowa to zamknięta taśma: wierzch od otworu do brzegu, krawędź i spód z powrotem.
  const ring = 2 * (M + 1);
  for (const sign of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const e = i / N, t = 0.497 - 0.98 * e * e * (3 - 2 * e), w = Math.max(0.002, half(t)), s0 = Math.min(slot(t), w * 0.6);
      const ys = (z: number) => height(t) + fall(t) * (z / w) ** 2.3;
      for (let j = 0; j <= M; j++) { const z = s0 + (w - s0) * Math.sin((j / M) * Math.PI * 0.5); pos.push(top[0] + t * length, top[1] + ys(z), sign * z); }
      for (let j = M; j >= 0; j--) { const u = Math.sin((j / M) * Math.PI * 0.5), z = s0 + (w - s0) * u * 0.94; pos.push(top[0] + t * length, top[1] + ys(z) - thick(t) * (0.75 + 0.25 * u), sign * z); }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < ring; j++) {
      const a = base + i * ring + j, c = base + i * ring + ((j + 1) % ring), d = a + ring, f = c + ring;
      if (sign > 0) idx.push(a, d, c, c, d, f); else idx.push(a, c, d, c, f, d);
    }
    for (const [i, flip] of [[0, sign < 0], [N, sign > 0]] as const) for (let j = 1; j < ring - 1; j++) { const o = base + i * ring; idx.push(...(flip ? [o, o + j + 1, o + j] : [o, o + j, o + j + 1])); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  b.add('saddle', 'saddle', { geometry: g, outline: [{ t: 'poly', p: [[top[0] + 0.5 * length, top[1] - 0.02], [top[0] + 0.45 * length, top[1]], [top[0] - 0.49 * length, top[1]], [top[0] - 0.2 * length, top[1] - 0.045]], z: 0 }] });
  for (const z of [0.022, -0.022]) b.add('saddle', 'steel', tube([add(top, [0.4 * length, -0.019, z * 0.45]), add(top, [0.27 * length, -0.028, z * 0.8]), [rails[0] + 0.05, rails[1] + 0.002, z], [rails[0] + 0.03, rails[1], z], [rails[0] - 0.025, rails[1], z], [rails[0] - 0.045, rails[1] + 0.006, z * 1.1], add(top, [-0.4 * length, -0.022, z * 1.5])], 0.0036, { seg: 12, samples: 60 }));
}

/** Cztery szerokie ramiona rozłożone nierówno względem korby, na pełnej osłonie dużej zębatki. */
export function roadSpider(b: BikeBuilder, bb: number, crank: number, rBig: number, z: number) {
  const ring = new THREE.Shape();
  ring.absarc(0, 0, rBig - 0.0065, 0, Math.PI * 2, false); ring.holes.push(circlePath(0, 0, rBig - 0.032));
  b.add('chainring', 'carbon', plate(ring, [0, bb, z + 0.0028], 0.0026, { bevel: 0.0008, curveSegments: 72 }));
  for (const d of [62, -45, -122, 132]) {
    const a = crank + rad(d), n: P = [Math.cos(a + Math.PI / 2), Math.sin(a + Math.PI / 2), 0], at = (r: number, zz: number): P => [Math.cos(a) * r, bb + Math.sin(a) * r, zz];
    b.add('chainring', 'carbon', loft([{ p: at(0.002, z + 0.011), rx: 0.0065, ry: 0.021 }, { p: at(0.026, z + 0.0105), rx: 0.006, ry: 0.0185 }, { p: at(rBig - 0.05, z + 0.008), rx: 0.005, ry: 0.018 }, { p: at(rBig - 0.032, z + 0.0055), rx: 0.0042, ry: 0.025 }, { p: at(rBig - 0.018, z + 0.0035), rx: 0.003, ry: 0.035 }, { p: at(rBig - 0.0085, z + 0.0025), rx: 0.0018, ry: 0.039 }], { seg: 24, exp: 3, up: n, samples: 30, smooth: true }));
    b.add('chainring', 'alu', lathe([[0, 0.0022], [0.0022, 0.0022], [0.0022, 0]], at(rBig - 0.009, z + 0.0045), [0, 0, 1], 14));
  }
}

const poly = (pts: P2[], k = 1) => { const sh = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? sh.lineTo(x * k, y * k) : sh.moveTo(x * k, y * k))); sh.closePath(); return sh; };
/** Obrys z punktów w milimetrach, z zaokrąglonymi narożnikami. */
const soft = (pts: P2[], k = 0.001) => new THREE.Shape(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x * k, y * k, 0)), true, 'catmullrom', 0.32).getPoints(pts.length * 7).map((p) => new THREE.Vector2(p.x, p.y)));

/** Tylna przerzutka szosowa z cięgnem od tyłu. Kształty w milimetrach od osi koła. */
export function roadRearDerailleur(b: BikeBuilder, rear: P, up1: P2, lo1: P2, cogZ: number) {
  const id = 'rear_derailleur', o = (z: number): P => [rear[0], rear[1], z];
  const bolt = (x: number, y: number, z: number, r: number) => b.add(id, 'steel', lathe([[0.0032, 0.0005], [0.0034, 0.0025], [r, 0.0025], [r + 0.001, 0.001], [r + 0.001, -0.005], [0, -0.005], [0, 0.0005]], [rear[0] + x / 1000, rear[1] + y / 1000, z], [0, 0, 1], 24));
  b.add(id, 'black', plate(soft([[6, -8], [9, -24], [0, -33], [-13, -31], [-16, -20], [-8, -12]]), o(0.0705), 0.007, { bevel: 0.0012 }),
    plate(soft([[-2, -14], [0, -26], [-16, -36], [-40, -40], [-52, -30], [-60, -14], [-52, -11], [-38, -14], [-20, -13]]), o(0.0785), 0.011, { bevel: 0.0022 }),
    plate(soft([[-30, -34], [-4, -36], [30, -46], [42, -58], [30, -74], [0, -72], [-26, -74], [-36, -62]]), o(0.083), 0.019, { bevel: 0.004 }));
  b.add(id, 'carbon', plate(soft([[-2, -41], [26, -50], [40, -61], [30, -70], [4, -61]]), o(0.0955), 0.006, { bevel: 0.0022 }));
  bolt(-7, -23, 0.0865, 0.0078); bolt(-40, -27, 0.087, 0.007);
  const k: P2 = [up1[0], up1[1]];
  b.add(id, 'black', lathe([[0, 0.02], [0.016, 0.02], [0.0195, 0.0165], [0.0205, 0.002], [0.019, 0], [0, 0]], [k[0] + 0.006, k[1] + 0.006, cogZ + 0.011], [0, 0, 1], 40));
  // Klatka: zewnętrzna blacha szeroka u góry i z trójkątnym końcem przy dolnym kółku.
  const dx = lo1[0] - up1[0], dy = lo1[1] - up1[1], at = (u: number, v: number): P2 => [up1[0] + dx * u + -dy * v, up1[1] + dy * u + dx * v];
  const outer = [at(-0.2, -0.08), at(-0.16, 0.16), at(0.12, 0.24), at(0.42, 0.14), at(0.72, 0.1), at(1.06, 0.14), at(1.16, 0.02), at(1.1, -0.42), at(0.98, -0.44), at(0.74, -0.12), at(0.4, -0.06), at(0.1, -0.16)];
  for (const [z, pts] of [[cogZ + 0.0085, outer], [cogZ - 0.0075, outer.map((p, i) => (i === 7 || i === 8 ? at(i === 7 ? 1.12 : 0.9, -0.14) : p))]] as const) b.add(id, 'black', plate(soft(pts as P2[], 1), [0, 0, z], 0.0026, { bevel: 0.0005 }));
  for (const c of [up1, lo1]) {
    b.add(id, 'plastic', plate(gear(11, 0.0205, 0.004), [c[0], c[1], cogZ], 0.0024));
    b.add(id, 'steel', cyl([c[0], c[1], cogZ - 0.01], [c[0], c[1], cogZ + 0.0108], 0.0042, 0.0042, 16));
  }
}

/** Przednia przerzutka szosowa na haku ramy. Kształty w milimetrach od osi suportu. */
export function roadFrontDerailleur(b: BikeBuilder, bb: number, ringZ: number) {
  const id = 'front_derailleur', o = (z: number): P => [0, bb, z];
  const cage: P2[] = [[-9, 128], [-42, 123], [-62, 112], [-88, 88], [-111, 64], [-106, 60], [-86, 70], [-68, 84], [-45, 97], [-22, 104], [-8, 106]];
  b.add(id, 'alu', plate(poly(cage, 0.001), o(ringZ + 0.0062), 0.0016, { bevel: 0.0003 }), plate(poly(cage.map(([x, y]): P2 => [x, y - (y < 106 ? 8 : 0)]), 0.001), o(ringZ - 0.0078), 0.0016, { bevel: 0.0003 }), box([-0.1055, bb + 0.0645, ringZ - 0.001], [0.006, 0.005, 0.015], { r: 0.001 }));
  b.add(id, 'black', plate(soft([[-52, 158], [-44, 176], [-30, 177], [-22, 160], [-14, 140], [-12, 124], [-40, 122], [-48, 136]]), o(ringZ - 0.008), 0.021, { bevel: 0.003 }), box([-0.032, bb + 0.153, ringZ - 0.026], [0.03, 0.034, 0.018], { r: 0.004, rot: [0, 0, rad(14)] }), cyl([-0.045, bb + 0.18, ringZ - 0.012], [-0.045, bb + 0.18, ringZ + 0.004], 0.006, 0.006, 18));
  b.add(id, 'steel', lathe([[0, 0.002], [0.0034, 0.002], [0.0036, 0.004], [0.0066, 0.004], [0.007, 0.0025], [0.007, -0.004]], [-0.017, bb + 0.153, ringZ - 0.004], [0, 0, 1], 22), cyl([-0.05, bb + 0.166, ringZ + 0.004], [-0.066, bb + 0.168, ringZ + 0.004], 0.0011, 0.0011, 8));
}

/** Tarcza z radiatorem: szeroki pas ze szczelinami i ciemne ramiona. */
export function finRotor(b: BikeBuilder, side: 'front' | 'rear', c: P, z: number, r: number) {
  const id = `${side}_disc`, sh = new THREE.Shape(), N = 180;
  for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2, q = r - 0.0012 + Math.cos(a * 12) * 0.0012; if (i) sh.lineTo(Math.cos(a) * q, Math.sin(a) * q); else sh.moveTo(q, 0); }
  sh.holes.push(circlePath(0, 0, r - 0.0165));
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, long = i % 2 === 0, q = r - (long ? 0.0085 : 0.007), h = new THREE.Path(), l = long ? 0.0048 : 0.0028, w = 0.0019, t = a + 0.5;
    for (let j = 0; j <= 14; j++) { const g = (j / 14) * Math.PI * 2, u = Math.cos(g) * l, v = Math.sin(g) * w, x = Math.cos(a) * q + u * Math.cos(t) - v * Math.sin(t), y = Math.sin(a) * q + u * Math.sin(t) + v * Math.cos(t); if (j) h.lineTo(x, y); else h.moveTo(x, y); }
    sh.holes.push(h);
  }
  const g = plate(sh, [c[0], c[1], z], 0.0018, { curveSegments: 48 });
  g.outline = [{ t: 'ring', c: [c[0], c[1]], r: r - 0.008, w: 0.0165, z }];
  b.add(id, 'polished', g);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, at = (q: number, d: number): P2 => [Math.cos(a + d) * q * 1000, Math.sin(a + d) * q * 1000];
    b.add(id, 'black', plate(soft([at(0.018, -0.32), at(0.034, -0.02), at(r - 0.0155, 0.1), at(r - 0.0155, 0.52), at(r - 0.024, 0.46), at(0.036, 0.36), at(0.018, 0.36)]), [c[0], c[1], z], 0.0026, { bevel: 0.0004 }));
  }
  b.add(id, 'black', lathe([[0.0135, z - 0.0055], [0.0215, z - 0.0055], [0.0235, z - 0.003], [0.0245, z + 0.0025], [0.0135, z + 0.0025], [0.0135, z - 0.0055]], [c[0], c[1], 0], [0, 0, 1], 44));
}

/** Pedał szosowy: pałąk z przodu, korpus na osi i zaczep na sprężynie z tyłu. */
export function clipPedal(b: BikeBuilder, end: P, sign: number) {
  // Ciężar tyłu ustawia wolny pedał prawie pionowo, pałąkiem do góry.
  const tilt = rad(sign > 0 ? 111 : 95);
  const c = add(end, [0, 0, 0.056 * sign]), ca = Math.cos(tilt), sa = Math.sin(tilt);
  const at = (x: number, y: number, z: number): P => [c[0] + (x - 0.016) * ca - y * sa, c[1] + (x - 0.016) * sa + y * ca, c[2] + z];
  const rot: P = [0, 0, tilt];
  b.add('pedals', 'steel', cyl(end, add(end, [0, 0, 0.03 * sign]), 0.0078, 0.0066, 20));
  b.add('pedals', 'black', cyl(add(end, [0, 0, 0.022 * sign]), add(end, [0, 0, 0.088 * sign]), 0.0095, 0.0085, 24), box(at(-0.008, 0.002, 0), [0.074, 0.011, 0.054], { rot, r: 0.004 }));
  b.add('pedals', 'plastic', loft([[-0.004, 0, -0.027], [0.022, 0.001, -0.026], [0.043, 0.002, -0.018], [0.052, 0.003, 0], [0.043, 0.002, 0.018], [0.022, 0.001, 0.026], [-0.004, 0, 0.027]].map(([x, y, z]): Station => ({ p: at(x!, y!, z!), rx: 0.0052, ry: 0.0045 })), { seg: 14, exp: 3, up: [-sa, ca, 0], samples: 40 }));
  b.add('pedals', 'accent', box(at(-0.05, 0.005, 0), [0.018, 0.014, 0.05], { rot, r: 0.004 }), box(at(-0.036, -0.007, 0), [0.026, 0.01, 0.046], { rot, r: 0.003 }));
  b.add('pedals', 'steel', cyl(at(-0.028, 0.004, -0.02), at(-0.028, 0.004, 0.02), 0.0052, 0.0052, 16));
}

/** Listwa pod koszyk z dwiema śrubami, gdy koszyka nie ma na rowerze. */
export function bottleMount(b: BikeBuilder, lo: P2, hi: P2) {
  const len = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]), d: P = [(hi[0] - lo[0]) / len, (hi[1] - lo[1]) / len, 0];
  const n: P = lo[0] > 0.02 && d[0] > 0.2 ? [-d[1], d[0], 0] : [d[1], -d[0], 0];
  const at = (h: number, out: number): P => [lo[0] + d[0] * h * len + n[0] * out, lo[1] + d[1] * h * len + n[1] * out, 0];
  b.add('bottle_cage', 'plastic', loft([{ p: at(0, 0.001), rx: 0.0085, ry: 0.0035 }, { p: at(0.1, 0.002), rx: 0.0095, ry: 0.0045 }, { p: at(0.5, 0.0015), rx: 0.0075, ry: 0.0035 }, { p: at(0.9, 0.002), rx: 0.0095, ry: 0.0045 }, { p: at(1, 0.001), rx: 0.0085, ry: 0.0035 }], { seg: 16, exp: 4, up: n, samples: 20 }));
  for (const h of [0.17, 0.87]) b.add('bottle_cage', 'black', lathe([[0, 0.0165], [0.006, 0.0165], [0.0068, 0.0155], [0.0068, 0.011], [0.0082, 0.0105], [0.0082, 0.004], [0, 0.004]], at(h, 0), n, 24));
}

/** Dźwignia sztywnej osi przedniego koła, po lewej stronie. */
export function axleLever(b: BikeBuilder, front: P, z: number) {
  b.add('front_hub', 'black', cyl([front[0], front[1], z], [front[0], front[1], z - 0.016], 0.0115, 0.0105, 28),
    loft([{ p: [front[0], front[1], z - 0.014], rx: 0.0045, ry: 0.0095 }, { p: [front[0] + 0.014, front[1] + 0.022, z - 0.018], rx: 0.004, ry: 0.0075 }, { p: [front[0] + 0.028, front[1] + 0.05, z - 0.017], rx: 0.0035, ry: 0.006 }], { seg: 16, exp: 3, up: [-0.8, 0.5, 0], samples: 20 }));
}
