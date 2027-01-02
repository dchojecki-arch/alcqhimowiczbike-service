/** Zapisuje model roweru opisany przez BikeSpec: {model.glb,manifest.json,schematic.json}. */
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP, KHRMaterialsClearcoat, KHRMaterialsEmissiveStrength } from '@gltf-transform/extensions';
import { meshopt, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { requireRegistryEntry } from '../../src/domain/registry';
import { modelManifestSchema, schematicSchema, type ModelManifest } from '../../src/engine/manifest';
import { buildBike, type BikeBuilder, type BikeSpec } from './bike';
import { MATERIALS, type Mat } from './materials';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** Model miejski używa celowo innej konwencji nazw, żeby sprawdzać adapter na prawdziwym pliku. */
const ALT_NAMES: Record<string, string> = {
  front_rim: 'Rim_Front', rear_rim: 'Rim_Rear', front_spokes: 'Spokes_Front', rear_spokes: 'Spokes_Rear', front_hub: 'Hub_Front', rear_hub: 'Hub_Rear',
  front_tire: 'Tyre_Front', rear_tire: 'Tyre_Rear', front_brake_caliper: 'VBrake.F', rear_brake_caliper: 'VBrake.R', saddle: 'Comfort-Saddle',
};

const linear = (hex: string): [number, number, number] => new THREE.Color(hex).toArray() as [number, number, number];
const round = (n: number, k = 1e4) => Math.round(n * k) / k;

function hotspots(id: string, b: BikeBuilder): ModelManifest['components'] {
  const a = b.anchors;
  const out: ModelManifest['components'] = {};
  const spot = (cid: string, position: [number, number, number], radius: number, note: string) => { out[cid] = { hotspot: { position: position.map((n) => round(n)) as [number, number, number], radius, note } }; };
  if (id === 'city-bike') {
    spot('front_brake_pads', [a.frontCal![0] - 0.03, a.frontCal![1] - 0.11, 0.024], 0.032, 'W tym modelu klocki są częścią geometrii zacisku.');
    spot('rear_brake_pads', [a.rearCal![0], a.rearCal![1] - 0.11, 0.024], 0.032, 'W tym modelu klocki są częścią geometrii zacisku.');
  }
  if (id === 'road-bike' || id === 'gravel-bike') {
    const integrated = 'Manetka jest zintegrowana z dźwignią hamulca.';
    spot('shifter', [a.hoodR![0] + 0.075, a.hoodR![1] - 0.03, a.hoodR![2] + 0.016], 0.026, integrated);
    if (id === 'road-bike') spot('front_shifter', [a.hoodL![0] + 0.075, a.hoodL![1] - 0.03, a.hoodL![2] - 0.016], 0.026, integrated);
  }
  if (id === 'ebike') {
    spot('motor_controller', [a.BB![0] + 0.06, a.BB![1] + 0.03, 0.046], 0.022, 'Element znajduje się wewnątrz obudowy silnika.');
    spot('torque_sensor', [a.BB![0] - 0.035, a.BB![1] - 0.01, 0.046], 0.02, 'Czujnik jest wewnątrz silnika, przy osi korby.');
    spot('wiring', [a.dtMid![0] + 0.13, a.dtMid![1] + 0.2, 0.03], 0.024, 'Przewody biegną wewnątrz rury dolnej.');
  }
  return out;
}

/** Materiały, które przyjmują kolor części. Stal, guma i mosiądz zostają sobą. */
const TINTED = new Set(['paint', 'black', 'carbon', 'alu', 'plastic', 'accent', 'dark_steel', 'brass', 'sidewall', 'saddle', 'leather']);

export interface ModelInfo { dir: string; label: string; demo: boolean; copyright: string; thumbnail: string | null; bicycleType?: string; /** Usuwa trójkąty, których brak nie zmienia kształtu o więcej niż 0,1 mm. */ light?: boolean }

/** Kawałek powierzchni części z obrazem: napis albo naklejka ze zdjęcia. Obraz to WebP z przezroczystością. */
export interface Decal { part: string; name: string; position: number[]; normal: number[]; uv: number[]; index: number[]; image: Uint8Array }

/** Łączy trójkąty tam, gdzie kształt, połysk i położenie napisu się nie zmieniają. Telefon rysuje wtedy kilka razy mniej. */
function lighten(doc: Document) {
  for (const p of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
    const position = p.getAttribute('POSITION')!, normal = p.getAttribute('NORMAL')!.getArray() as Float32Array, uv = p.getAttribute('TEXCOORD_0')?.getArray() as Float32Array | undefined, index = p.getIndices()!;
    const count = position.getCount(), step = uv ? 5 : 3, attributes = new Float32Array(count * step);
    for (let i = 0; i < count; i++) { attributes.set(normal.subarray(i * 3, i * 3 + 3), i * step); if (uv) attributes.set(uv.subarray(i * 2, i * 2 + 2), i * step + 3); }
    const [less] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(index.getArray()!), position.getArray() as Float32Array, 3, attributes, step, uv ? [0.001, 0.001, 0.001, 0.05, 0.05] : [0.001, 0.001, 0.001], null, 0, 0.0001, ['ErrorAbsolute']);
    index.setArray(new Uint32Array(less));
  }
}

export async function writeModel(spec: BikeSpec, info: ModelInfo, decals: Decal[] = []) {
  const b = buildBike(spec);
  const doc = new Document();
  doc.getRoot().getAsset().generator = 'bike-service-3d-explorer/scripts/models';
  doc.getRoot().getAsset().copyright = info.copyright;
  const buffer = doc.createBuffer();
  const scene = doc.createScene(spec.id);
  const root = doc.createNode('bicycle');
  scene.addChild(root);
  const clearcoat = doc.createExtension(KHRMaterialsClearcoat);
  const strength = doc.createExtension(KHRMaterialsEmissiveStrength);
  const palette: Record<string, Mat> = { ...MATERIALS, paint: { ...spec.paint, clearcoat: 1 }, accent: { color: spec.accent, metal: 0.8, rough: 0.3 } };
  const mats = new Map<string, ReturnType<typeof doc.createMaterial>>();
  const material = (base: string, id: string) => {
    const tint = spec.finish?.[`${id}.${base}`] ?? (TINTED.has(base) ? spec.finish?.[id] : undefined);
    const name = tint ? `${base}_${id}` : base;
    let m = mats.get(name);
    if (!m) {
      const d = palette[base] && { ...palette[base], ...(typeof tint === 'string' ? { color: tint } : tint) };
      if (!d) throw new Error(`Brak materiału ${name}`);
      m = doc.createMaterial(name).setBaseColorFactor([...linear(d.color), 1]).setMetallicFactor(d.metal).setRoughnessFactor(d.rough);
      if (d.emissive) m.setEmissiveFactor(linear(d.emissive)).setExtension('KHR_materials_emissive_strength', strength.createEmissiveStrength().setEmissiveStrength(1.4));
      if (d.clearcoat) m.setExtension('KHR_materials_clearcoat', clearcoat.createClearcoat().setClearcoatFactor(d.clearcoat).setClearcoatRoughnessFactor(0.12));
      mats.set(name, m);
    }
    return m;
  };
  const pictures = new Map<string, ReturnType<typeof doc.createMaterial>>();
  const picture = (d: Decal) => {
    let m = pictures.get(d.name);
    if (!m) {
      doc.createExtension(EXTTextureWebP).setRequired(true);
      m = doc.createMaterial(`napis_${d.name}`).setBaseColorTexture(doc.createTexture(d.name).setImage(d.image).setMimeType('image/webp')).setMetallicFactor(0).setRoughnessFactor(0.45)
        // Aplikacja sama włącza i wyłącza przezroczystość części, więc BLEND zamieniałby tło napisu w czarne pole. Próg działa zawsze.
        .setAlphaMode('MASK').setAlphaCutoff(0.35);
      m.getBaseColorTextureInfo()!.setWrapS(33071).setWrapT(33071);
      pictures.set(d.name, m);
    }
    return m;
  };
  const groups = new Map<string, ReturnType<typeof doc.createNode>>();
  const components: ModelManifest['components'] = {};
  const shapes: { componentId: string; z: number; shape: unknown }[] = [];
  let triangles = 0;

  for (const [id, part] of b.parts) {
    const reg = requireRegistryEntry(id);
    const name = (spec.id === 'city-bike' && ALT_NAMES[id]) || id;
    const gname = `group_${reg.groups[0]}`;
    let g = groups.get(gname);
    if (!g) { g = doc.createNode(gname); root.addChild(g); groups.set(gname, g); }
    const mesh = doc.createMesh(name);
    const byMat = Map.groupBy(part.pieces, (p) => p.material);
    for (const [mat, list] of byMat) {
      const merged = mergeGeometries(list.map((p) => { const q = p.geometry.index ? p.geometry : p.geometry.clone(); if (!q.index) q.setIndex(Array.from({ length: q.getAttribute('position').count }, (_, i) => i)); return q; }));
      if (!merged) throw new Error(`Nie można scalić geometrii ${id}/${mat}`);
      merged.translate(-part.pivot[0], -part.pivot[1], -part.pivot[2]);
      triangles += merged.index!.count / 3;
      mesh.addPrimitive(doc.createPrimitive().setMaterial(material(mat, id))
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(merged.getAttribute('position').array)).setBuffer(buffer))
        .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(merged.getAttribute('normal').array)).setBuffer(buffer))
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(merged.index!.array)).setBuffer(buffer)));
    }
    for (const d of decals.filter((q) => q.part === id)) {
      const array = (type: 'VEC3' | 'VEC2', list: number[]) => doc.createAccessor().setType(type).setArray(new Float32Array(list)).setBuffer(buffer);
      triangles += d.index.length / 3;
      mesh.addPrimitive(doc.createPrimitive().setMaterial(picture(d)).setAttribute('POSITION', array('VEC3', d.position.map((n, i) => n - part.pivot[i % 3]!))).setAttribute('NORMAL', array('VEC3', d.normal)).setAttribute('TEXCOORD_0', array('VEC2', d.uv))
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(d.index)).setBuffer(buffer)));
    }
    // Kwantyzacja zmienia transformację węzła z siatką, dlatego punkt obrotu trzyma węzeł nadrzędny.
    const pivot = doc.createNode(name).setTranslation(part.pivot);
    pivot.addChild(doc.createNode(`${name}__geometry`).setMesh(mesh));
    g.addChild(pivot);
    components[id] = { meshes: [name] };
    for (const o of part.outline) {
      const { z, ...rest } = o;
      const r2 = (p: [number, number]) => [round(p[0]), round(p[1])];
      shapes.push({ componentId: id, z: round(z), shape: rest.t === 'ring' ? { ...rest, c: r2(rest.c), r: round(rest.r), w: round(rest.w) } : { ...rest, p: rest.p.map(r2) } });
    }
  }
  Object.assign(components, hotspots(spec.id, b));

  if (info.light) {
    await doc.transform(weld());
    lighten(doc);
    triangles = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + p.getIndices()!.getCount() / 3, 0);
  }
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10 }));
  const dir = info.dir;
  await mkdir(dir, { recursive: true });
  await io.write(`${dir}/model.glb`, doc);

  const a = b.anchors;
  const x0 = a.rear![0] - spec.R - 0.06, x1 = a.front![0] + spec.R + 0.06, y1 = 1.16;
  shapes.sort((p, q) => p.z - q.z);
  await writeFile(`${dir}/schematic.json`, JSON.stringify(schematicSchema.parse({ viewBox: [round(x0), 0, round(x1 - x0), y1], shapes })));
  const manifest = modelManifestSchema.parse({
    id: spec.id, version: '1', label: info.label, bicycleType: info.bicycleType ?? spec.id, demo: info.demo, file: 'model.glb', schematic: 'schematic.json', thumbnail: info.thumbnail,
    transform: { rotation: [0, 0, 0], scale: 1 }, components,
  } satisfies ModelManifest);
  await writeFile(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
  const kb = async (f: string) => Math.round((await stat(`${dir}/${f}`)).size / 1024);
  console.log(`${spec.id}: ${b.parts.size} części, ${Math.round(triangles / 1000)}k trójkątów, GLB ${await kb('model.glb')} kB, schemat ${await kb('schematic.json')} kB, rozstaw ${(a.front![0] - a.rear![0]).toFixed(3)} m`);
}
