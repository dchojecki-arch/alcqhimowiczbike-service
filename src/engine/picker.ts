import { Raycaster, Vector2, type Camera, type Mesh, type Object3D } from 'three';
import { acceleratedRaycast } from 'three-mesh-bvh';

const raycaster = new Raycaster();
raycaster.firstHitOnly = true;
const ndc = new Vector2();

/** Cienkie części (szprychy, linki) trafia się trudno, więc przy pudle sprawdzamy okolicę kursora. */
const RING = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]] as const;

export function enableFastRaycast(meshes: Iterable<Mesh>) {
  for (const m of meshes) m.raycast = acceleratedRaycast;
}

export function pickAt(x: number, y: number, rect: { left: number; top: number; width: number; height: number }, camera: Camera, targets: Object3D[], tolerance: number): string | null {
  const cast = (px: number, py: number) => {
    ndc.set(((px - rect.left) / rect.width) * 2 - 1, -((py - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(targets, false)[0];
    return hit ? { id: hit.object.userData.componentId as string, distance: hit.distance } : null;
  };
  const direct = cast(x, y);
  if (direct) return direct.id;
  let best: { id: string; distance: number } | null = null;
  for (const [dx, dy] of RING) { const h = cast(x + dx * tolerance, y + dy * tolerance); if (h && (!best || h.distance < best.distance)) best = h; }
  return best?.id ?? null;
}
