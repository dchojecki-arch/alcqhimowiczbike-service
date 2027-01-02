/** Zamienia ramę odrysowaną na zdjęciu na metry w układzie roweru. Położenie aparatu jest znane z dopasowania. */
import type { z } from 'zod';
import type { TracedFrame } from '../models/bike';
import { onPlane, type Fit, type V2 } from './fit';
import type { inputSchema } from './input';

type Input = NonNullable<z.infer<typeof inputSchema>['rama_ze_zdjecia']>;

export function traceFrame(input: Input, poses: Fit['poses']): TracedFrame {
  const on = (plik: string, px: V2, zMm: number) => {
    const p = poses.find((q) => q.plik === plik);
    if (!p) throw new Error(`${plik}: rama jest odrysowana ze zdjęcia, którego nie ma w „zdjecia”.`);
    return onPlane(p.pose, p.focal, p.size, px, zMm / 1000);
  };
  const each = (v: number | number[], i: number, n: number, what: string) => {
    if (typeof v === 'number') return v;
    if (v.length !== n) throw new Error(`${what}: podaj jedną liczbę albo po jednej na punkt (${n}), jest ${v.length}.`);
    return v[i]!;
  };
  const flat = (m: { plik: string; punkt: [number, number]; z_mm: number }): V2 => { const q = on(m.plik, m.punkt, m.z_mm); return [q[0], q[1]]; };
  const s = input.zawieszenie;
  return {
    tubes: input.rury.map((t) => ({
      part: t.czesc, mirrored: t.obie_strony, ...(t.material === 'guma' ? { material: 'plastic' as const } : {}),
      stations: t.punkty.map(([x, y, h], i) => {
        const zMm = each(t.z_mm, i, t.punkty.length, `${t.czesc}, z_mm`);
        const q = on(t.plik, [x, y], zMm);
        return { p: [q[0], q[1], zMm / 1000], h: h * q[2], w: each(t.szerokosc_mm, i, t.punkty.length, `${t.czesc}, szerokosc_mm`) / 1000 };
      }),
    })),
    suspension: s && { pivot: flat(s.os_wahacza), linkTop: flat(s.lacznik_gora), linkBottom: flat(s.lacznik_dol), shockFront: flat(s.damper_przod) },
    cages: input.koszyki.filter((c) => !c.sama_listwa).map((c): [V2, V2] => [flat(c.dol), flat(c.gora)]),
    mounts: input.koszyki.filter((c) => c.sama_listwa).map((c): [V2, V2] => [flat(c.dol), flat(c.gora)]),
  };
}
