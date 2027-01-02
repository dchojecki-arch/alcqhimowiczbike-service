import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { getRegistryEntry } from '../../src/domain/registry';
import type { BikeSpec } from '../models/bike';
import { SPECS } from '../models/specs';
import { POINTS, type PhotoMarks } from './fit';

const mark = z.strictObject({ plik: z.string(), punkt: z.tuple([z.number(), z.number()]), z_mm: z.number().default(0) });
const perPoint = z.union([z.number(), z.array(z.number())]);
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
    barSweep: z.number(), fork: z.enum(['suspension', 'rigid']), bar: z.enum(['riser', 'flat', 'drop', 'swept']), brake: z.enum(['disc', 'rim']), rimBrake: z.enum(['v', 'caliper']), rotor: z.number(),
    singleSpeed: z.boolean(), chainrings: z.array(z.number().int()).min(1).max(3), cogs: z.array(z.number().int()).min(1).max(13), cogInUse: z.number().int(),
    rimDepth: z.number(), rimW: z.number(), frameScale: z.number(), tread: z.enum(['knob', 'file', 'slick']), sidewall: z.boolean(), stanchions: z.enum(['gold', 'black']), straightFork: z.boolean(), pulleys: z.tuple([z.tuple([z.number(), z.number()]), z.tuple([z.number(), z.number()])]), rearSuspension: z.boolean(),
    extras: z.array(z.enum(['display', 'bell', 'lights', 'bottle', 'mudguards', 'kickstand', 'rack', 'ebike'])),
  }).partial(),
  kolory: z.strictObject({ rama: color, akcent: color.optional() }).catchall(finish),
  /** Nietypowa rama odrysowana z jednego zdjęcia z boku. Punkt rury to [x, y, grubość widoczna w pikselach]. */
  rama_ze_zdjecia: z.strictObject({
    rury: z.array(z.strictObject({
      czesc: z.enum(['top_tube', 'down_tube', 'seat_tube', 'chain_stays', 'seat_stays', 'swingarm']), plik: z.string(), punkty: z.array(z.tuple([z.number(), z.number(), z.number()])).min(2),
      szerokosc_mm: perPoint, z_mm: perPoint.default(0), obie_strony: z.boolean().default(false),
    })).min(1),
    zawieszenie: z.strictObject({ os_wahacza: mark, lacznik_gora: mark, lacznik_dol: mark, damper_przod: mark }).optional(),
    koszyki: z.array(z.strictObject({ dol: mark, gora: mark })).default([]),
  }).optional(),
  zdjecia: z.array(z.strictObject({ plik: z.string(), punkty: z.partialRecord(z.enum(POINTS), px), opona_przod: z.array(px).optional(), opona_tyl: z.array(px).optional() })).min(3),
});

export async function readInput(path: string) {
  const data = inputSchema.parse(JSON.parse(await readFile(path, 'utf8')));
  const { rama, akcent, ...rest } = data.kolory;
  const unknown = Object.keys(rest).filter((id) => !getRegistryEntry(id));
  if (unknown.length) throw new Error(`Nieznane części w „kolory”: ${unknown.join(', ')}. Identyfikatory są w src/domain/registry.ts.`);
  const typical = SPECS.find((s) => s.id === data.typ)!;
  const { extras, ...traits } = data.cechy;
  const tireW = data.opona.szerokosc_mm / 1000;
  const base: BikeSpec = {
    ...typical, ...traits, id: data.id, label: data.nazwa, paint: { ...typical.paint, color: rama, metal: 0.1 }, accent: akcent ?? typical.accent, tireW, R: data.opona.srednica_obreczy_mm / 2000 + tireW * 0.95,
    rimW: traits.rimW ?? Math.min(typical.rimW, tireW * 0.8), extras: extras ? new Set(extras) : typical.extras, finish: rest as BikeSpec['finish'],
  };
  return { data, base, photos: data.zdjecia as PhotoMarks[] };
}
