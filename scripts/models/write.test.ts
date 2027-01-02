import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import { expect, it } from 'vitest';
import { SPECS } from './specs';
import { writeModel } from './write';

const triangles = (d: Document) => d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + p.getIndices()!.getCount() / 3, 0);

it('lżejszy model ma mniej trójkątów, te same części i ten sam rozmiar', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'rower-'));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const make = async (light: boolean) => {
    await writeModel(SPECS[0]!, { dir, label: 'test', demo: false, copyright: 'test', thumbnail: null, light });
    return io.read(join(dir, 'model.glb'));
  };
  const full = await make(false), less = await make(true);
  await rm(dir, { recursive: true });
  expect(triangles(less)).toBeLessThan(triangles(full) * 0.75);
  const names = (d: Document) => d.getRoot().listNodes().map((n) => n.getName()).sort();
  expect(names(less)).toEqual(names(full));
  const [a, b] = [full, less].map((d) => getBounds(d.getRoot().listScenes()[0]!)) as [ReturnType<typeof getBounds>, ReturnType<typeof getBounds>];
  for (const k of ['min', 'max'] as const) a[k].forEach((v, i) => expect(Math.abs(v - b[k][i]!)).toBeLessThan(0.0005));
}, 60_000);
