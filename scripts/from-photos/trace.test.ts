import { expect, it } from 'vitest';
import { projector, type Pose, type V2 } from './fit';
import { traceFrame } from './trace';

const pose: Pose = [Math.PI - 0.1, 0.05, 0.01, 0, 0, 1.8], size: V2 = [1000, 563], focal = 706;
const poses = [{ plik: 'bok.jpg', size, focal, steer: 0, pose }];
const see = (x: number, y: number, z: number): V2 => { const q = projector(pose, focal, size)([x, y, z]); return [q[0], q[1]]; };

it('odtwarza położenie i grubość rury odrysowanej ze zdjęcia', () => {
  const depth = projector(pose, focal, size)([0.2, 0.6, -0.05])[2];
  const r = traceFrame({ rury: [{ czesc: 'swingarm', plik: 'bok.jpg', punkty: [[...see(0.2, 0.6, -0.05), (0.03 * focal) / depth], [...see(-0.3, 0.37, -0.068), 10]], szerokosc_mm: 14, z_mm: [-50, -68], obie_strony: true }], koszyki: [] }, poses);
  const [a, b] = r.tubes[0]!.stations;
  expect(a!.p[0]).toBeCloseTo(0.2, 5); expect(a!.p[1]).toBeCloseTo(0.6, 5); expect(b!.p[0]).toBeCloseTo(-0.3, 5);
  expect(a!.h).toBeCloseTo(0.03, 3); expect(a!.w).toBeCloseTo(0.014, 6);
});

it('zatrzymuje się, gdy liczba szerokości nie pasuje do liczby punktów', () => {
  expect(() => traceFrame({ rury: [{ czesc: 'top_tube', plik: 'bok.jpg', punkty: [[1, 1, 1], [2, 2, 2]], szerokosc_mm: [40], z_mm: 0, obie_strony: false }], koszyki: [] }, poses)).toThrow('top_tube, szerokosc_mm');
  expect(() => traceFrame({ rury: [{ czesc: 'top_tube', plik: 'inne.jpg', punkty: [[1, 1, 1], [2, 2, 2]], szerokosc_mm: 40, z_mm: 0, obie_strony: false }], koszyki: [] }, poses)).toThrow('inne.jpg');
});
