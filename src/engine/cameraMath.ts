import { Box3, MathUtils, Spherical, Vector3 } from 'three';

export interface Pose { position: Vector3; target: Vector3 }
export interface Viewport { width: number; height: number; fov: number; insets: Insets }
export interface Insets { top: number; right: number; bottom: number; left: number }
export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Kąt od pionu. Ograniczenie nie pozwala wejść pod podłoże ani przewrócić widoku. */
export const MIN_POLAR = 0.02;
export const MAX_POLAR = Math.PI * 0.56;
export const NEAR_CLEARANCE = 0.06;

/** Tangensy połówek kąta widzenia dla obszaru niezasłoniętego panelami. */
export function freeTangents({ width, height, fov, insets }: Viewport) {
  const v = Math.tan(MathUtils.degToRad(fov) / 2);
  const freeW = Math.max(width - insets.left - insets.right, width * 0.25);
  const freeH = Math.max(height - insets.top - insets.bottom, height * 0.25);
  return { v: v * (freeH / height), h: v * (width / height) * (freeW / width) };
}

const corners = (b: Box3) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));

/** Najmniejsza odległość, z której cały prostopadłościan mieści się w wolnym obszarze. */
export function fitDistance(box: Box3, target: Vector3, direction: Vector3, view: Viewport, margin = 1.12): number {
  const d = direction.clone().normalize();
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), d);
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  right.normalize();
  const up = new Vector3().crossVectors(d, right);
  const t = freeTangents(view);
  let need = 0;
  for (const c of corners(box)) {
    c.sub(target);
    need = Math.max(need, c.dot(d) + (Math.max(Math.abs(c.dot(right)) / t.h, Math.abs(c.dot(up)) / t.v) * margin));
  }
  return need;
}

const insideAny = (p: Vector3, boxes: readonly Box3[], pad: number) => boxes.some((b) => p.x > b.min.x - pad && p.x < b.max.x + pad && p.y > b.min.y - pad && p.y < b.max.y + pad && p.z > b.min.z - pad && p.z < b.max.z + pad);

/** Pozycja docelowa: kadruje część i odsuwa kamerę, dopóki stoi ona wewnątrz innej części. */
export function focusPose(box: Box3, direction: Vector3, view: Viewport, obstacles: readonly Box3[], { margin = 1.9, minDistance = 0.3 } = {}): Pose {
  const target = box.getCenter(new Vector3());
  const d = direction.clone().normalize();
  let dist = Math.max(minDistance, fitDistance(box, target, d, view, margin));
  const position = new Vector3();
  for (let i = 0; i < 80; i++, dist += 0.03) {
    position.copy(target).addScaledVector(d, dist);
    if (!insideAny(position, obstacles, NEAR_CLEARANCE)) break;
  }
  return { position, target };
}

/**
 * Tor kamery wokół roweru. Interpolujemy we współrzędnych sferycznych względem środka roweru,
 * więc przejście z lewej na prawą stronę okrąża rower. Gdy próbka toru wpada w część,
 * łuk zostaje wypchnięty na zewnątrz.
 */
export function planPath(from: Pose, to: Pose, center: Vector3, obstacles: readonly Box3[]): (t: number) => Pose {
  const a = new Spherical().setFromVector3(from.position.clone().sub(center));
  const b = new Spherical().setFromVector3(to.position.clone().sub(center));
  // Nad samym rowerem azymut jest nieokreślony, więc bierzemy go z drugiego końca.
  if (a.phi < 0.05) a.theta = b.theta;
  if (b.phi < 0.05) b.theta = a.theta;
  let dTheta = b.theta - a.theta;
  if (dTheta > Math.PI) dTheta -= Math.PI * 2;
  if (dTheta < -Math.PI) dTheta += Math.PI * 2;

  const at = (t: number, bulge: number): Vector3 => new Vector3()
    .setFromSpherical(new Spherical(MathUtils.lerp(a.radius, b.radius, t) + bulge * Math.sin(Math.PI * t), MathUtils.lerp(a.phi, b.phi, t), a.theta + dTheta * t).makeSafe())
    .add(center);
  let bulge = 0;
  const clear = (k: number) => {
    let left = !insideAny(from.position, obstacles, 0);
    for (let i = 1; i < 48; i++) {
      const hit = insideAny(at(i / 48, k), obstacles, NEAR_CLEARANCE * 0.5);
      if (!hit) left = true;
      // Użytkownik mógł sam wjechać w część. Liczy się dopiero odcinek po wyjściu z niej.
      else if (left && i < 47) return false;
    }
    return true;
  };
  while (bulge < 3 && !clear(bulge)) bulge += 0.08;

  return (t) => t <= 0 ? { position: from.position.clone(), target: from.target.clone() } : t >= 1 ? { position: to.position.clone(), target: to.target.clone() }
    : { position: at(t, bulge), target: from.target.clone().lerp(to.target, t) };
}

export const CAMERA_VIEWS = ['perspective', 'front', 'side', 'rear', 'top'] as const;
export type CameraView = (typeof CAMERA_VIEWS)[number];
export const VIEW_DIRECTIONS: Record<CameraView, readonly [number, number, number]> = {
  perspective: [0.62, 0.3, 1], front: [1, 0.06, 0.0001], side: [0.0001, 0.03, 1], rear: [-1, 0.06, 0.0001], top: [0, 1, 0.03],
};

export function viewPose(view: CameraView, box: Box3, viewport: Viewport): Pose {
  const target = box.getCenter(new Vector3());
  const d = new Vector3(...VIEW_DIRECTIONS[view]).normalize();
  return { target, position: target.clone().addScaledVector(d, fitDistance(box, target, d, viewport, view === 'perspective' ? 0.92 : 1.04)) };
}
