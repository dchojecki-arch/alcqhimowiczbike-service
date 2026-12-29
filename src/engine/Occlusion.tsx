import { useThree } from '@react-three/fiber';
import { useCallback, type RefObject } from 'react';
import { Raycaster, Vector3 } from 'three';
import type { BikeModel } from './modelLoader';
import type { SceneData } from './sceneTypes';

const ray = new Raycaster();

/** Zwraca części, które z bieżącej pozycji kamery zasłaniają wybraną część. */
export function useOcclusionProbe(model: BikeModel | null, data: SceneData, explode: RefObject<{ t: number }>) {
  const camera = useThree((s) => s.camera);
  return useCallback((selectedId: string | null): Set<string> => {
    const out = new Set<string>();
    if (!model || !selectedId) return out;
    const leaves = new Set(data.leavesOf(selectedId));
    const meshes = [...model.parts.values()].filter((p) => p.nodes[0]?.object.visible).flatMap((p) => p.meshes);
    for (const id of leaves) {
      const part = model.parts.get(id);
      if (!part) continue;
      const box = part.box.clone().translate(part.explode.clone().multiplyScalar(explode.current.t));
      const c = box.getCenter(new Vector3()), s = box.getSize(new Vector3());
      // Duże części widać mimo drobnych przesłonięć.
      if (s.length() > 0.45) continue;
      for (const [x, y, z] of [[0, 0, 0], [0.3, 0.3, 0], [-0.3, 0.3, 0], [0.3, -0.3, 0], [-0.3, -0.3, 0]] as const) {
        const p = new Vector3(c.x + s.x * x, c.y + s.y * y, c.z + s.z * z);
        ray.set(camera.position, p.clone().sub(camera.position).normalize());
        ray.firstHitOnly = false;
        ray.far = camera.position.distanceTo(p);
        const hits = ray.intersectObjects(meshes, false).sort((a, b) => a.distance - b.distance);
        for (const h of hits) { const hid = h.object.userData.componentId as string; if (leaves.has(hid)) break; out.add(hid); }
      }
    }
    return out;
  }, [model, data, camera, explode]);
}
