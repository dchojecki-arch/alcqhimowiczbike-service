import { describe, expect, it } from 'vitest';
import { SPECS } from '../models/specs';
import { buildBike } from '../models/bike';
import { fit, geometry, onPlane, POINTS, projector, type PhotoMarks, type Pose, type Shape, type V2 } from './fit';

const base = SPECS.find((s) => s.id === 'city-bike')!;
const size: V2 = [1600, 1200];
const typical: Shape = { bb: base.bb, cs: base.cs, reach: base.reach, stack: base.stack, ha: base.ha, sa: base.sa, ht: base.ht, rake: base.rake, seatTube: base.seatTube, topTubeDrop: base.topTubeDrop, saddleHeight: base.saddleHeight, saddleShift: 0, saddleLength: 0.28, stem: base.stem, stemHeight: 0.042, barWidth: base.barWidth };
const known: Shape = { ...typical, reach: typical.reach + 0.03, stack: typical.stack - 0.04, cs: typical.cs - 0.02, ha: typical.ha + 2, saddleHeight: typical.saddleHeight + 0.06, barWidth: typical.barWidth - 0.05 };
const steer = 8;
const poses: Pose[] = [[Math.PI, 0.1, 0, 0, 0, 2.6], [Math.PI - 0.8, 0.2, 0.02, 0.05, 0, 2.8], [Math.PI + 0.8, 0.15, 0, -0.05, 0.03, 2.7], [0, 0.1, 0, 0, 0, 2.6], [0.8, 0.3, 0, 0, 0.05, 2.9], [-0.8, 0.2, -0.03, 0, 0, 2.7]];

/** Zdjęcia, w których każdy punkt jest przesunięty o znany, powtarzalny błąd wskazania do 1,5 px. */
function photos(shape: Shape): PhotoMarks[] {
  const g = geometry(shape, base, steer);
  return poses.map((pose, i) => {
    const pr = projector(pose, 1400, size);
    const off = (k: number) => 1.5 * Math.sin(12.9898 * (i * 31 + k));
    return { plik: `${i}.jpg`, punkty: Object.fromEntries(POINTS.map((p, k) => { const q = pr(g.points[p]); return [p, [q[0] + off(k), q[1] + off(k + 50)]]; })) };
  });
}

describe('wymiary roweru ze zdjęć', () => {
  it('odczytuje położenie punktu na płaszczyźnie z piksela', () => {
    const q = projector(poses[1]!, 1400, size)([0.3, 0.6, -0.05]);
    const p = onPlane(poses[1]!, 1400, size, [q[0], q[1]], -0.05);
    expect(p[0]).toBeCloseTo(0.3, 6); expect(p[1]).toBeCloseTo(0.6, 6);
  });

  it('odzyskuje znany kształt mimo błędu wskazania punktów', () => {
    const r = fit(photos(known), base, size);
    for (const k of ['reach', 'stack', 'cs', 'saddleHeight', 'barWidth', 'seatTube'] as const) expect(Math.abs(r.shape[k] - known[k]), k).toBeLessThan(0.008);
    expect(Math.abs(r.shape.ha - known.ha)).toBeLessThan(1);
    for (const p of r.poses) expect(Math.abs(p.steer - steer), p.plik).toBeLessThan(3);
    expect(Math.abs(r.focal / 1400 - 1)).toBeLessThan(0.03);
  }, 30000);

  it('wskazuje na liście najgorszych punkt oznaczony w złym miejscu', () => {
    const marks = photos(known);
    marks[2]!.punkty.siodlo_przod![0] += 90;
    const r = fit(marks, base, size);
    expect(r.worst[0]).toMatchObject({ photo: '2.jpg', name: 'siodlo_przod' });
    expect(Math.abs(r.shape.saddleHeight - known.saddleHeight)).toBeLessThan(0.015);
  }, 30000);

  it('nie liczy zdjęcia, na którym jest za mało punktów', () => {
    const marks = photos(known);
    marks[0]!.punkty = { os_przod_l: [1, 1] };
    expect(() => fit(marks, base, size)).toThrow('0.jpg: wskaż co najmniej 5 punktów');
  });

  it('używa tych samych wzorów co generator modelu', () => {
    const a = buildBike({ ...base, ...known }).anchors, g = geometry(known, base);
    for (const [x, y] of [[a.front!, g.front], [a.rear!, g.rear]] as const) { expect(x[0]).toBeCloseTo(y[0], 5); expect(x[1]).toBeCloseTo(y[1], 5); }
  });
});
