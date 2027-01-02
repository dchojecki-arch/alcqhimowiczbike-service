import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { getRegistryEntry } from '../../src/domain/registry';
import type { BikeSpec } from '../models/bike';
import { SPECS } from '../models/specs';
import { POINTS, type PhotoMarks } from './fit';

const px = z.tuple([z.number(), z.number()]);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const finish = z.union([color, z.object({ color: color.optional(), metal: z.number().min(0).max(1).optional(), rough: z.number().min(0).max(1).optional() })]);

/** Plik rower.json: co widać na zdjęciach. Nieznane pola to błąd, żeby literówka nie przeszła bez śladu. */
export const inputSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  nazwa: z.string(),
  typ: z.enum(SPECS.map((s) => s.id) as [string, ...string[]]),
  opona: z.strictObject({ srednica_obreczy_mm: z.number().min(300).max(640), szerokosc_mm: z.number().min(18).max(130) }),
  cechy: z.strictObject({
    fork: z.enum(['suspension', 'rigid']), bar: z.enum(['riser', 'flat', 'drop', 'swept']), brake: z.enum(['disc', 'rim']), rimBrake: z.enum(['v', 'caliper']), rotor: z.number(),
    singleSpeed: z.boolean(), chainrings: z.array(z.number().int()).min(1).max(3), cogs: z.array(z.number().int()).min(1).max(13), cogInUse: z.number().int(),
    rimDepth: z.number(), rimW: z.number(), frameScale: z.number(), tread: z.enum(['knob', 'file', 'slick']), sidewall: z.boolean(), rearSuspension: z.boolean(),
    extras: z.array(z.enum(['display', 'bell', 'lights', 'bottle', 'mudguards', 'kickstand', 'rack', 'ebike'])),
  }).partial(),
  kolory: z.strictObject({ rama: color }).catchall(finish),
  zdjecia: z.array(z.strictObject({ plik: z.string(), punkty: z.partialRecord(z.enum(POINTS), px), opona_przod: z.array(px).optional(), opona_tyl: z.array(px).optional() })).min(3),
});

export async function readInput(path: string) {
  const data = inputSchema.parse(JSON.parse(await readFile(path, 'utf8')));
  const { rama, ...rest } = data.kolory;
  const unknown = Object.keys(rest).filter((id) => !getRegistryEntry(id));
  if (unknown.length) throw new Error(`Nieznane części w „kolory”: ${unknown.join(', ')}. Identyfikatory są w src/domain/registry.ts.`);
  const typical = SPECS.find((s) => s.id === data.typ)!;
  const { extras, ...traits } = data.cechy;
  const tireW = data.opona.szerokosc_mm / 1000;
  const base: BikeSpec = {
    ...typical, ...traits, id: data.id, label: data.nazwa, paint: { ...typical.paint, color: rama, metal: 0.1 }, tireW, R: data.opona.srednica_obreczy_mm / 2000 + tireW * 0.95,
    rimW: traits.rimW ?? Math.min(typical.rimW, tireW * 0.8), extras: extras ? new Set(extras) : typical.extras, finish: rest as BikeSpec['finish'],
  };
  return { data, base, photos: data.zdjecia as PhotoMarks[] };
}
