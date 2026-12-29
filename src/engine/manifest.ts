import { z } from 'zod';

const vec3 = z.tuple([z.number(), z.number(), z.number()]);

/** Punkt dla części, której model nie wydziela jako osobnej geometrii. */
export const hotspotSchema = z.object({ position: vec3, radius: z.number().positive(), note: z.string() });
export type Hotspot = z.infer<typeof hotspotSchema>;

/**
 * Manifest opisuje jeden plik GLB. Dzięki niemu model z inną strukturą nazw
 * podłącza się bez zmian w kodzie: wystarczy przypisać mesh do componentId.
 */
export const modelManifestSchema = z.object({
  id: z.string(), version: z.string(), label: z.string(), bicycleType: z.string(),
  /** Model poglądowy, który nie przedstawia konkretnej marki. */
  demo: z.boolean(),
  file: z.string(),
  schematic: z.string().nullable(),
  thumbnail: z.string().nullable(),
  /** Obrót i skala do układu: +X przód, +Y góra, +Z strona napędu, metry. */
  transform: z.object({ rotation: vec3, scale: z.number().positive() }),
  components: z.record(z.string(), z.object({
    meshes: z.array(z.string()).optional(), hotspot: hotspotSchema.optional(),
    viewDirection: vec3.optional(), explode: vec3.optional(),
  })),
});
export type ModelManifest = z.infer<typeof modelManifestSchema>;

const point = z.tuple([z.number(), z.number()]);
export const schematicSchema = z.object({
  viewBox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  shapes: z.array(z.object({
    componentId: z.string(), z: z.number(),
    shape: z.discriminatedUnion('t', [
      z.object({ t: z.literal('poly'), p: z.array(point) }),
      z.object({ t: z.literal('ring'), c: point, r: z.number(), w: z.number() }),
      z.object({ t: z.literal('line'), p: z.array(point), w: z.number() }),
    ]),
  })),
});
export type Schematic = z.infer<typeof schematicSchema>;
