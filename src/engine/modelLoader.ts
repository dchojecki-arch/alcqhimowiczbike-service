import { Box3, Group, Vector3, type BufferGeometry, type Material, type Mesh, type Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MeshBVH } from 'three-mesh-bvh';
import { requireRegistryEntry } from '../domain/registry';
import type { Hotspot, ModelManifest } from './manifest';
import { createPartMaterial, createPartUniforms, type PartUniforms } from './materials';
import { loadManifest, ModelLoadError } from './modelLoaderLite';
import { resolveComponents, type Resolution } from './modelResolver';

export interface ModelPart {
  id: string;
  nodes: { object: Object3D; rest: Vector3 }[];
  meshes: Mesh[];
  uniforms: PartUniforms;
  /** Obrys w złożonym rowerze, w układzie modelu. */
  box: Box3;
  /** Obrysy poszczególnych siatek. Dokładniejsze przeszkody dla kamery niż jeden duży prostopadłościan. */
  obstacles: Box3[];
  explode: Vector3;
  viewDirection: Vector3;
}
export interface BikeModel {
  manifest: ModelManifest;
  root: Group;
  parts: Map<string, ModelPart>;
  hotspots: Map<string, Hotspot>;
  resolution: Resolution;
  bounds: Box3;
  dispose(): void;
}

async function fetchWithProgress(url: string, signal: AbortSignal, onProgress: (p: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new ModelLoadError(`Nie udało się pobrać modelu (${res.status}).`);
  // Przy kompresji HTTP Content-Length nie odpowiada liczbie odebranych bajtów.
  const total = res.headers.get('content-encoding') ? 0 : Number(res.headers.get('content-length'));
  if (!res.body || !total) return res.arrayBuffer();
  const out = new Uint8Array(total);
  let at = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > total) throw new ModelLoadError('Plik modelu ma nieprawidłowy rozmiar.');
    out.set(value, at);
    at += value.length;
    onProgress(at / total);
  }
  if (at !== total) throw new ModelLoadError('Pobieranie modelu zostało przerwane.');
  return out.buffer;
}

/** Opis modelu wykonanego dla konkretnego roweru. Części rozpoznajemy po nazwach siatek z rejestru, więc wystarcza sam plik GLB. */
const ownManifest = (file: string): ModelManifest => ({ id: 'own', version: '1', label: 'Model tego roweru', bicycleType: '', demo: false, file, schematic: null, thumbnail: null, transform: { rotation: [0, 0, 0], scale: 1 }, components: {} });

/** `ownUrl` wskazuje model wykonany dla konkretnego roweru i zastępuje model z manifestu. */
export async function loadBikeModel(manifestUrl: string | null, ownUrl: string | null, signal: AbortSignal, onProgress: (p: number) => void): Promise<BikeModel> {
  const manifest = ownUrl ? ownManifest(ownUrl) : await loadManifest(manifestUrl!, signal);
  const base = new URL(ownUrl ? document.baseURI : manifestUrl!, document.baseURI);
  const buffer = await fetchWithProgress(new URL(manifest.file, base).href, signal, onProgress);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buffer, new URL('.', base).href).catch(() => { throw new ModelLoadError('Plik GLB jest uszkodzony albo używa nieobsługiwanego formatu.'); });
  const model = prepareModel(gltf.scene, manifest);
  if (signal.aborted) { model.dispose(); throw new DOMException('Przerwano', 'AbortError'); }
  return model;
}

export function prepareModel(scene: Object3D, manifest: ModelManifest): BikeModel {
  const root = new Group();
  root.add(scene);
  scene.rotation.set(...manifest.transform.rotation);
  scene.scale.setScalar(manifest.transform.scale);
  root.updateMatrixWorld(true);

  const resolution = resolveComponents(scene, manifest);
  const parts = new Map<string, ModelPart>();
  const hotspots = new Map<string, Hotspot>();
  const originals = new Set<Material>();
  const created = new Set<Material>();
  const geometries = new Set<BufferGeometry>();

  for (const [id, binding] of resolution.bindings) {
    if (binding.kind === 'hotspot') { hotspots.set(id, binding.hotspot); continue; }
    const reg = requireRegistryEntry(id);
    const override = manifest.components[id];
    const uniforms = createPartUniforms();
    const meshes: Mesh[] = [];
    const materials = new Map<Material, Material>();
    for (const node of binding.nodes) node.traverse((o) => {
      if (!('isMesh' in o)) return;
      const mesh = o as Mesh;
      const swap = (m: Material) => {
        originals.add(m);
        let c = materials.get(m);
        if (!c) { c = createPartMaterial(m, uniforms); materials.set(m, c); created.add(c); }
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
      mesh.userData.componentId = id;
      meshes.push(mesh);
    });
    const obstacles = meshes.map((m) => new Box3().setFromObject(m, true));
    const box = obstacles.reduce((b, x) => b.union(x), new Box3());
    // Przesunięcie jest w układzie modelu, a węzeł może mieć obróconego rodzica.
    parts.set(id, {
      id, meshes, uniforms, box, obstacles, nodes: binding.nodes.map((object) => ({ object, rest: object.position.clone() })),
      explode: new Vector3(...(override?.explode ?? reg.explode)), viewDirection: new Vector3(...(override?.viewDirection ?? reg.viewDirection)),
    });
  }
  scene.traverse((o) => {
    if (!('isMesh' in o)) return;
    const mesh = o as Mesh;
    mesh.castShadow = false;
    geometries.add(mesh.geometry);
    mesh.geometry.boundsTree ??= new MeshBVH(mesh.geometry);
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (!created.has(m)) originals.add(m);
  });

  return {
    manifest, root, parts, hotspots, resolution, bounds: new Box3().setFromObject(root, true),
    dispose() {
      for (const g of geometries) { g.boundsTree = undefined; g.dispose(); }
      for (const m of [...originals, ...created]) {
        for (const v of Object.values(m)) if (v && typeof v === 'object' && 'isTexture' in v) (v as { dispose(): void }).dispose();
        m.dispose();
      }
      root.removeFromParent();
    },
  };
}

const q = new Vector3();
/** Ustawia części w położeniu między złożonym (0) a rozłożonym (1). */
export function applyExplode(model: BikeModel, t: number) {
  for (const part of model.parts.values())
    for (const { object, rest } of part.nodes) {
      q.copy(part.explode).multiplyScalar(t);
      if (object.parent) { const s = object.parent.getWorldScale(new Vector3()); q.applyQuaternion(object.parent.getWorldQuaternion(object.quaternion.clone()).invert()).divide(s); }
      object.position.copy(rest).add(q);
    }
  model.root.updateMatrixWorld(true);
}
export const partBox = (part: ModelPart, t: number) => part.box.clone().translate(q.copy(part.explode).multiplyScalar(t));
