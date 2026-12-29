import { readFile } from 'node:fs/promises';
import { logoLevel, logoPose } from './LogoBackdrop';
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { BICYCLE_TYPES } from '../domain/entities';
import { COMPONENT_REGISTRY, isAssembly } from '../domain/registry';
import { COMPONENT_STATUSES } from '../domain/status';
import { focusPose, planPath, viewPose, type Viewport } from './cameraMath';
import { CAMERA_VIEWS } from './cameraTypes';
import { layoutLabels } from './labelLayout';
import { modelManifestSchema, schematicSchema, type ModelManifest } from './manifest';
import { applyExplode, partBox, prepareModel } from './modelLoader';
import { enableFastRaycast, pickAt } from './picker';
import { FrameMonitor, initialTier } from './quality';
import { visualState } from './visualState';

const dir = (t: string) => new URL(`../../public/models/bicycles/${t}/`, import.meta.url);
async function load(type: string) {
  const manifest = modelManifestSchema.parse(JSON.parse(await readFile(new URL('manifest.json', dir(type)), 'utf8')));
  const file = await readFile(new URL(manifest.file, dir(type)));
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(file).buffer, '');
  return prepareModel(gltf.scene, manifest);
}
const inside = (p: Vector3, b: Box3) => b.containsPoint(p);
const views: Viewport[] = [{ width: 1440, height: 830, fov: 32, insets: { top: 8, right: 480, bottom: 120, left: 316 } }, { width: 390, height: 730, fov: 32, insets: { top: 60, right: 0, bottom: 350, left: 0 } }];

describe.each(BICYCLE_TYPES)('model %s', (type) => {
  it('wiąże każdą zadeklarowaną część i nie zostawia siatek bez przypisania', async () => {
    const m = await load(type);
    expect(m.resolution.missing).toEqual([]);
    expect(m.resolution.unassigned).toEqual([]);
    expect(m.parts.size).toBeGreaterThan(35);
    expect(m.manifest.demo).toBe(true);
    for (const [id, h] of m.hotspots) { expect(m.parts.has(id)).toBe(false); expect(h.note.length).toBeGreaterThan(10); }
    const schematic = schematicSchema.parse(JSON.parse(await readFile(new URL(m.manifest.schematic!, dir(type)), 'utf8')));
    expect(schematic.shapes.length).toBeGreaterThan(20);
    m.dispose();
  });
  it('kamera nie kończy ani nie przechodzi przez geometrię', async () => {
    const m = await load(type);
    const obstacles = [...m.parts.values()].flatMap((p) => p.obstacles);
    const whole = m.bounds;
    for (const view of views) {
      const start = viewPose('perspective', whole, view);
      for (const p of m.parts.values()) {
        const to = focusPose(p.box, p.viewDirection, view, obstacles);
        const path = planPath(start, to, whole.getCenter(new Vector3()), obstacles);
        for (let k = 0; k <= 1; k += 1 / 60) { const at = path(k).position; expect(obstacles.some((b) => inside(at, b)), `${p.id} ${k.toFixed(2)}`).toBe(false); }
      }
    }
    m.dispose();
  }, 20_000);
  it('każdą część można trafić kursorem w jej własnym ujęciu', async () => {
    const m = await load(type);
    m.root.updateMatrixWorld(true);
    const obstacles = [...m.parts.values()].flatMap((p) => p.obstacles);
    const meshes = [...m.parts.values()].flatMap((p) => p.meshes);
    enableFastRaycast(meshes);
    const view: Viewport = { width: 1000, height: 700, fov: 32, insets: { top: 0, right: 0, bottom: 0, left: 0 } };
    const rect = { left: 0, top: 0, width: view.width, height: view.height };
    const camera = new PerspectiveCamera(view.fov, view.width / view.height, 0.01, 50);
    const unreachable = [...m.parts.values()].filter((p) => {
      const pose = focusPose(p.box, p.viewDirection, view, obstacles);
      camera.position.copy(pose.position);
      camera.lookAt(pose.target);
      camera.updateMatrixWorld();
      for (let y = 100; y < 600; y += 10) for (let x = 200; x < 800; x += 10) if (pickAt(x, y, rect, camera, meshes, 0) === p.id) return false;
      return true;
    }).map((p) => p.id);
    expect(unreachable).toEqual([]);
    m.dispose();
  }, 60_000);
  it('widok rozłożony wraca dokładnie do złożonego', async () => {
    const m = await load(type);
    const before = [...m.parts.values()].map((p) => p.nodes[0]!.object.position.toArray());
    applyExplode(m, 1);
    const w = m.parts.get('front_tire')!;
    expect(new Box3().setFromObject(w.nodes[0]!.object, true).getCenter(new Vector3()).distanceTo(partBox(w, 1).getCenter(new Vector3()))).toBeLessThan(0.02);
    applyExplode(m, 0);
    [...m.parts.values()].forEach((p, i) => p.nodes[0]!.object.position.toArray().forEach((v, k) => expect(v).toBeCloseTo(before[i]![k]!, 6)));
    m.dispose();
  });
});

describe('dopasowanie nazw siatek', () => {
  const manifest = (components: ModelManifest['components'] = {}): ModelManifest => ({ id: 't', version: '1', label: 't', bicycleType: 'x', demo: true, file: '', schematic: null, thumbnail: null, transform: { rotation: [0, 0, 0], scale: 1 }, components });
  const mesh = (name: string) => { const m = new Mesh(new BoxGeometry(), new MeshStandardMaterial()); m.name = name; return m; };
  it('łączy kilka siatek w jedną część i nie zgaduje brakujących', () => {
    const g = new Group().add(mesh('saddle'), mesh('Siodlo.Lewe'), mesh('Siodlo.Prawe'), mesh('Dekoracja'));
    const m = prepareModel(g, manifest({ saddle: { meshes: ['Siodlo.Lewe', 'Siodlo.Prawe'] }, bell: { meshes: ['Dzwonek'] } }));
    expect(m.parts.get('saddle')!.meshes).toHaveLength(2);
    expect(m.resolution.missing).toEqual(['bell']);
    expect(m.resolution.unassigned).toContain('Dekoracja');
    expect(m.parts.has('chain')).toBe(false);
  });
  it('zwalnia pamięć karty graficznej', () => {
    const s = mesh('saddle'); let freed = 0;
    s.geometry.addEventListener('dispose', () => freed++); (s.material as MeshStandardMaterial).addEventListener('dispose', () => freed++);
    prepareModel(new Group().add(s), manifest()).dispose();
    expect(freed).toBe(2);
  });
});

describe('ujęcia i wygląd', () => {
  it('cały rower mieści się w wolnym miejscu w każdym ujęciu', () => {
    const box = new Box3(new Vector3(-0.9, 0, -0.35), new Vector3(1, 1.1, 0.35));
    for (const view of views) for (const v of CAMERA_VIEWS) {
      const p = viewPose(v, box, view);
      expect(p.position.toArray().every(Number.isFinite)).toBe(true);
      expect(p.position.distanceTo(p.target)).toBeLessThan(12);
    }
  });
  it('kolor zależy od statusu, a części bez danych i sprawne pozostają neutralne', () => {
    const ctx = { mode: 'service' as const, selected: new Set<string>(), hovered: new Set<string>(), occluders: new Set<string>() };
    for (const s of COMPONENT_STATUSES) { const v = visualState('chain', s, ctx); expect(v.fill + v.rim > 0).toBe(!['GOOD', 'UNKNOWN'].includes(s)); }
    expect(visualState('chain', 'GOOD', { ...ctx, mode: 'component', selected: new Set(['saddle']) }).ghost).toBe(1);
  });
  it('opisy nie nachodzą na siebie i nie wychodzą poza kadr', () => {
    const items = Array.from({ length: 44 }, (_, i) => ({ id: `${i}`, x: 300 + ((i * 97) % 700), y: 100 + ((i * 53) % 500), width: 120, height: 27 }));
    const out = layoutLabels(items, { left: 300, right: 1000, top: 12, bottom: 760 });
    for (const a of out) { expect(a.top).toBeGreaterThanOrEqual(11.9); expect(a.top + 27).toBeLessThanOrEqual(760.1); for (const b of out) if (a !== b && a.side === b.side) expect(Math.abs(a.top - b.top)).toBeGreaterThanOrEqual(27); }
  });
  it('jakość spada po serii wolnych klatek, ale nie po przerwie', () => {
    const m = new FrameMonitor(26, 10);
    expect(Array.from({ length: 10 }, () => m.push(0.016)).some(Boolean)).toBe(false);
    expect(Array.from({ length: 30 }, () => m.push(0.5)).some(Boolean)).toBe(false);
    expect(Array.from({ length: 10 }, () => m.push(0.05)).some(Boolean)).toBe(true);
    expect(initialTier({ cores: 8, memory: 8, coarsePointer: false, renderer: 'SwiftShader' })).toBe('performance');
    expect(initialTier({ cores: 8, memory: 4, coarsePointer: true, renderer: 'Adreno' })).toBe('balanced');
  });
  it('rejestr ma unikalne identyfikatory, a części zespołów istnieją', () => {
    const ids = COMPONENT_REGISTRY.map((r) => r.componentId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of COMPONENT_REGISTRY) if (isAssembly(r.componentId)) for (const c of r.children!) expect(ids).toContain(c);
  });
});

describe('logo w tle sceny', () => {
  it('nie odciąga uwagi od wybranej części i statusów', () => {
    expect(logoLevel('standard', false)).toBe(1);
    expect(logoLevel('standard', true)).toBe(0);
    expect(logoLevel('technical', false)).toBe(0);
    expect(logoLevel('service', false)).toBeLessThan(0.5);
  });
  it('zawsze stoi po przeciwnej stronie roweru niż kamera', () => {
    for (let a = -3; a <= 3; a += 0.5) {
      const p = logoPose(a, 0.3);
      expect(p.x * Math.sin(a) + p.z * Math.cos(a)).toBeLessThan(-1.2);
    }
    // Widok z góry: logo leży pod rowerem.
    const top = logoPose(0.4, Math.PI / 2);
    expect(Math.hypot(top.x, top.z)).toBeLessThan(0.01);
    expect(top.y).toBeLessThan(0);
  });
});
