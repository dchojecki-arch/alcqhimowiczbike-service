import { afterAll, beforeAll, expect, it } from 'vitest';
import { SPECS } from '../models/specs';
import { openPage } from './browser';
import { locateCloseUps, makeDecals, startPictures, unitTo, within } from './decals';
import { geometry, locate, projector, type Pose, type V2, type V3 } from './fit';

const spec = SPECS.find((s) => s.id === 'full-suspension-bike')!;
const size: V2 = [1200, 800];
const side = { plik: 'bok.png', size, focal: 1000, steer: 0, pose: [0.05, 0.04, 0, 0, 0, 2.6] as Pose };
const at = (p: V3): V2 => { const q = projector(side.pose, side.focal, size)(p); return [q[0], q[1]]; };
let tools: Awaited<ReturnType<typeof openPage>>;
beforeAll(async () => { tools = await openPage(); }, 60_000);
afterAll(() => tools.browser.close());

it('czworokąt zachowuje rogi i proste', () => {
  const q: V2[] = [[10, 20], [200, 5], [230, 90], [0, 120]], f = unitTo(q);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => { const p = f(u!, v!); expect(p[0]).toBeCloseTo(q[i]![0]); expect(p[1]).toBeCloseTo(q[i]![1]); });
});

it('odzyskuje położenie aparatu ze zbliżenia', () => {
  const pose: Pose = [0.3, 0.5, 0.05, 0.1, -0.05, 1.3];
  const points: V3[] = [[0, 0.33, 0.07], [0.2, 0.6, 0.03], [0.4, 0.9, 0.02], [0.1, 0.8, -0.02], [-0.1, 0.7, 0.04], [0.3, 0.5, 0.03], [0.05, 0.5, -0.03]];
  const px = points.map((p) => { const q = projector(pose, 1100, size)(p); return [q[0], q[1]] as V2; });
  const r = locate(points, px, size, 1000);
  expect(Math.max(...r.errors)).toBeLessThan(1.5);
});

it('kładzie napis na powierzchni części, na drugiej stronie i na drugim kole', async () => {
  const g = geometry({ ...spec, saddleShift: 0, saddleLength: 0.28, stemHeight: 0.042 }, spec);
  const mid = spec.R - spec.tireW * 0.5, c = g.rear;
  const tyre = (a: number, r: number) => at([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, spec.tireW / 2]);
  const tube = (t: number, d: number) => at([0.004 + t * 0.5, spec.bb + 0.004 + t * 0.549 + d, 0.028]);
  const litery = { kolor: '#ffffff', ksztalty: [[[0, 0], [1, 0], [1, 1], [0, 1]]] as [number, number][][] };
  const list: Parameters<typeof startPictures>[0] = [
    { nazwa: 'opona', czesc: 'rear_tire', miejsce: { plik: 'bok.png', rogi: [tyre(2, mid + 0.008), tyre(1.8, mid + 0.008), tyre(1.8, mid - 0.008), tyre(2, mid - 0.008)] }, litery, druga_strona: false, kopie: [{ czesc: 'front_tire', obrot: 90 }] },
    { nazwa: 'rama', czesc: 'down_tube', miejsce: { plik: 'bok.png', rogi: [tube(0.4, 0.01), tube(0.6, 0.01), tube(0.6, -0.005), tube(0.4, -0.005)] }, litery, druga_strona: true, kopie: [] },
  ];
  const out = await makeDecals(list, spec, [side], await startPictures(list, tools.page, async () => undefined));
  expect(out.map((d) => d.part)).toEqual(['rear_tire', 'front_tire', 'down_tube', 'down_tube']);
  const radius = (d: (typeof out)[number], o: V3) => Math.hypot(d.position[0]! - o[0], d.position[1]! - o[1]);
  expect(radius(out[0]!, g.rear)).toBeCloseTo(radius(out[1]!, g.front), 4);
  for (const d of out) {
    // Ściany patrzą tam, gdzie normalne: inaczej napis byłby widoczny od środka roweru.
    const [a, b, e] = [0, 1, 2].map((k) => d.position.slice(d.index[k]! * 3, d.index[k]! * 3 + 3)) as [V3, V3, V3];
    const u = b.map((v, i) => v - a[i]!) as V3, w = e.map((v, i) => v - a[i]!) as V3;
    const cross = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    expect(cross.reduce((s, v, i) => s + v * d.normal[d.index[0]! * 3 + i]!, 0)).toBeGreaterThan(0);
  }
  expect(out[2]!.position[2]).toBeGreaterThan(0);
  expect(out[3]!.position[2]).toBeCloseTo(-out[2]!.position[2]!);
  expect(out[3]!.uv[0]).toBeCloseTo(1 - out[2]!.uv[0]!);
}, 60_000);

it('zbliżenie wskazuje punkt, którego nie ma na modelu: mówi który', () => {
  expect(() => locateCloseUps([{ plik: 'z.png', pary: Array.from({ length: 5 }, () => ({ tu: [1, 1] as V2, tam: { plik: 'bok.png', punkt: [1, 1] as V2 }, czesc: 'down_tube' })) }], spec, { poses: [side], focal: 1000 }, [size])).toThrow(/bok\.png \[1, 1\].*down_tube/);
});

it('kładzie napis od góry, tylko w środku obrysu', async () => {
  const rogi: V2[] = [[0, 0], [100, 0], [100, 20], [0, 20]], x = 100, half = 6;
  const list: Parameters<typeof startPictures>[0] = [{
    nazwa: 'góra', czesc: 'top_tube', obraz: { plik: 'bok.png', rogi: rogi as [V2, V2, V2, V2] }, obrys: [[0, 0], [50, 0], [50, 20], [0, 20]],
    miejsce: { z_gory: [[x, -half], [x + 60, -half], [x + 60, half], [x, half]] }, litery: { kolor: '#ffffff', ksztalty: [[[0, 0], [1, 0], [1, 1]]] }, druga_strona: false, kopie: [],
  }];
  const [d] = await makeDecals(list, spec, [side], await startPictures(list, tools.page, async () => undefined));
  const xs = d!.position.filter((_, i) => i % 3 === 0);
  expect(Math.min(...xs)).toBeCloseTo(x / 1000, 2);
  expect(Math.max(...xs)).toBeLessThan((x + 35) / 1000);
  expect(d!.normal[1]).toBeGreaterThan(0.5);
}, 60_000);

it('rozpoznaje punkt w obrysie i tuż przy nim', () => {
  const box: V2[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
  expect([within(box, [5, 5], 0), within(box, [11, 5], 2), within(box, [13, 5], 2)]).toEqual([true, true, false]);
});
