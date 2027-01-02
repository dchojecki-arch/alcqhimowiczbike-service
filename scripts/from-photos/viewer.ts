/** Podgląd modelu roweru w jednym pliku HTML. Ten sam kod rysuje model w położeniu aparatu ze zdjęcia. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface ViewerData { glb: string; czesci: Record<string, string>; wymiary: [string, string][] }
export interface Shot { matrix: number[]; fov: number; size: [number, number]; steer: number; axis: [number, number, number]; origin: [number, number, number] }
declare global { interface Window { __gotowe?: boolean; __zdjecie?: (shot: Shot) => HTMLCanvasElement; __widok?: (name: string) => void } }

const data = JSON.parse(document.getElementById('dane')!.textContent!) as ViewerData;
const host = document.getElementById('scena')!;
const info = document.getElementById('czesc')!;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
// Rower i światło się nie ruszają, więc cień wystarczy policzyć raz.
renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
host.append(renderer.domElement);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
const sun = new THREE.DirectionalLight('#fff', 1.6);
sun.position.set(1.2, 3, -1.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 6; sun.shadow.normalBias = 0.012; sun.shadow.bias = -0.002;
Object.assign(sun.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 0.5, far: 7 });
const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.22 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
scene.add(sun, floor);

const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 30);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.minDistance = 0.5; controls.maxDistance = 7; controls.maxPolarAngle = Math.PI * 0.52;
const VIEWS: Record<string, [number, number, number]> = { skos: [0.62, 0.3, -1], lewa: [0, 0.05, -1], prawa: [0, 0.05, 1], przod: [1, 0.12, -0.0001], tyl: [-1, 0.12, -0.0001], gora: [-0.12, 1, -0.1] };
function view(name: string) {
  const d = new THREE.Vector3(...(VIEWS[name] ?? VIEWS.skos!)).normalize();
  // Najmniejsza odległość, z której mieści się cały rower.
  const box = new THREE.Box3().setFromObject(bike), t = Math.tan((camera.fov * Math.PI) / 360) * 0.9;
  box.getCenter(controls.target);
  const right = new THREE.Vector3(0, 1, 0).cross(d).normalize(), up = d.clone().cross(right);
  let dist = 0;
  for (const p of hull) {
    const q = p.clone().sub(controls.target);
    dist = Math.max(dist, q.dot(d) + Math.max(Math.abs(q.dot(up)) / t, Math.abs(q.dot(right)) / t / camera.aspect));
  }
  camera.position.copy(controls.target).addScaledVector(d, dist); controls.update();
}
function resize() { const w = host.clientWidth, h = host.clientHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); draw(); }
/** Rysuje tylko wtedy, gdy coś się zmieniło. Stojący rower nie zużywa baterii ani procesora. */
let waiting = 0;
function draw() { waiting ||= requestAnimationFrame(() => { waiting = 0; controls.update(); renderer.render(scene, camera); }); }
function drawNow() { cancelAnimationFrame(waiting); waiting = 0; renderer.render(scene, camera); }
controls.addEventListener('change', draw);

/** Napisy wczytujemy z adresów data:, bo strona z podglądem może zabraniać adresów blob:. */
const pictures = (parser: GLTFParser) => ({
  name: 'napisy',
  async loadTexture(index: number) {
    const json = parser.json as { textures: { source?: number; extensions?: { EXT_texture_webp?: { source: number } } }[]; images: { bufferView: number; mimeType: string }[] };
    const texture = json.textures[index]!, image = json.images[texture.extensions?.EXT_texture_webp?.source ?? texture.source!]!;
    const bytes = new Uint8Array(await parser.getDependency('bufferView', image.bufferView) as ArrayBuffer);
    let s = ''; for (const c of bytes) s += String.fromCharCode(c);
    const t = await new THREE.TextureLoader().loadAsync(`data:${image.mimeType};base64,${btoa(s)}`);
    t.flipY = false; t.anisotropy = 8;
    return t;
  },
});
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(pictures).parseAsync(Uint8Array.from(atob(data.glb), (c) => c.charCodeAt(0)).buffer, '');
const bike = gltf.scene;
bike.traverse((o) => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.Material, flat = m.alphaTest > 0; o.castShadow = !flat; o.receiveShadow = true; if (flat) Object.assign(m, { alphaTest: 0, transparent: true, depthWrite: false }); } });
scene.add(bike);
/** Co dwudziesty wierzchołek wystarcza, żeby znać obrys roweru. */
const hull: THREE.Vector3[] = [];
bike.updateMatrixWorld(true);
bike.traverse((o) => { if (o instanceof THREE.Mesh) { const a = o.geometry.getAttribute('position'); for (let i = 0; i < a.count; i += 20) hull.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld)); } });

const partOf = (o: THREE.Object3D | null): string | null => { for (; o; o = o.parent) if (data.czesci[o.name]) return o.name; return null; };
const glow = new THREE.Color('#e5372a');
let chosen: string | null = null;
const original = new Map<THREE.Mesh, THREE.Material>();
function choose(id: string | null) {
  for (const [m, mat] of original) m.material = mat;
  original.clear(); chosen = id;
  info.textContent = id ? data.czesci[id]! : 'Kliknij część roweru, żeby zobaczyć jej nazwę.';
  if (id) bike.getObjectByName(id)?.traverse((o) => { if (o instanceof THREE.Mesh) { original.set(o, o.material); const c = (o.material as THREE.MeshStandardMaterial).clone(); c.emissive.copy(glow); c.emissiveIntensity = 0.55; o.material = c; } });
  draw();
}
const ray = new THREE.Raycaster();
let down: [number, number] = [0, 0];
renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
  const id = partOf(ray.intersectObject(bike, true)[0]?.object ?? null);
  choose(id === chosen ? null : id);
});
document.querySelectorAll<HTMLButtonElement>('[data-widok]').forEach((b) => b.addEventListener('click', () => view(b.dataset.widok!)));
document.getElementById('wymiary')!.replaceChildren(...data.wymiary.flatMap(([k, v]) => { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; return [a, b]; }));

window.__widok = (name) => { resize(); view(name); drawNow(); };
window.__zdjecie = (shot) => {
  const cam = new THREE.PerspectiveCamera(shot.fov, shot.size[0] / shot.size[1], 0.05, 30);
  cam.matrixAutoUpdate = false; cam.matrix.set(...(shot.matrix as Parameters<THREE.Matrix4['set']>)).invert(); cam.updateMatrixWorld(true);
  // Na zdjęciu kierownica bywa skręcona, w modelu stoi prosto. Przód obraca się tylko na czas porównania.
  const pivot = new THREE.Group(), front: [THREE.Object3D, THREE.Object3D][] = [];
  const origin = new THREE.Vector3(...shot.origin);
  pivot.position.copy(origin); bike.add(pivot); bike.updateMatrixWorld(true);
  for (const name of ['group_front', 'group_cockpit']) { const g = bike.getObjectByName(name); if (g?.parent) { front.push([g, g.parent]); pivot.attach(g); } }
  pivot.quaternion.setFromAxisAngle(new THREE.Vector3(...shot.axis), shot.steer);
  const size = renderer.getSize(new THREE.Vector2()), ratio = renderer.getPixelRatio();
  renderer.setPixelRatio(1); renderer.setSize(...shot.size); floor.visible = false;
  // Obraz trzeba skopiować od razu, bo za chwilę płótno wróci do rozmiaru strony.
  renderer.render(scene, cam);
  const copy = document.createElement('canvas'); [copy.width, copy.height] = shot.size; copy.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
  pivot.quaternion.identity(); pivot.updateMatrixWorld(true);
  for (const [g, parent] of front) parent.attach(g);
  pivot.removeFromParent(); floor.visible = true;
  renderer.setPixelRatio(ratio); renderer.setSize(size.x, size.y);
  return copy;
};

new ResizeObserver(resize).observe(host);
resize(); choose(null); view('skos');
window.__gotowe = true;
