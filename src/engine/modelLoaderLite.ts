import { modelManifestSchema, type ModelManifest } from './manifest';

export class ModelLoadError extends Error { name = 'ModelLoadError'; }

/** Wczytanie manifestu bez Three.js, żeby schemat 2D nie pobierał silnika 3D. */
export async function loadManifest(url: string, signal?: AbortSignal): Promise<ModelManifest> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new ModelLoadError(`Nie znaleziono opisu modelu (${res.status}).`);
  const parsed = modelManifestSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new ModelLoadError('Opis modelu ma nieprawidłowy format.');
  return parsed.data;
}
