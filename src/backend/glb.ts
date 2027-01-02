import { COMPONENT_REGISTRY } from '../domain/registry';
import { MODEL_DATA_PREFIX, MODEL_MAX_BYTES } from '../domain/shop';
import { ServiceError } from './errors';

const PART_NAMES = new Set(COMPONENT_REGISTRY.flatMap((r) => r.meshNames));
interface Gltf { nodes?: { name?: string }[]; buffers?: { uri?: string }[]; images?: { uri?: string }[] }
const refuse = (message: string) => new ServiceError('INVALID', 'Nie można użyć tego modelu.', { file: message });

/** Sprawdza, czy plik naprawdę jest kompletnym modelem roweru z rozpoznawalnymi częściami. Czyta tylko nagłówek i opis sceny. */
export function assertBikeModel(dataUrl: string) {
  const body = dataUrl.slice(MODEL_DATA_PREFIX.length);
  const size = Math.floor(body.replace(/=+$/, '').length * 0.75);
  if (size > MODEL_MAX_BYTES) throw refuse(`Model może mieć najwyżej ${MODEL_MAX_BYTES / 1024 / 1024} MB.`);
  /** Dekoduje początek pliku. Base64 dzieli się na czwórki znaków po trzy bajty. */
  const head = (bytes: number) => { const part = body.slice(0, Math.ceil(bytes / 3) * 4); return Uint8Array.from(atob(part), (c) => c.charCodeAt(0)).slice(0, bytes); };
  let gltf: Gltf;
  try {
    const start = head(20), view = new DataView(start.buffer);
    // Kolejno: „glTF”, wersja 2, długość całego pliku i blok JSON.
    if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 || view.getUint32(16, true) !== 0x4e4f534a) throw new Error();
    const json = view.getUint32(12, true);
    if (view.getUint32(8, true) !== size || 20 + json > size) throw new Error();
    gltf = JSON.parse(new TextDecoder().decode(head(20 + json).subarray(20))) as Gltf;
  } catch { throw refuse('To nie jest kompletny plik modelu .glb.'); }
  if ([...(gltf.buffers ?? []), ...(gltf.images ?? [])].some((x) => x.uri && !x.uri.startsWith('data:'))) throw refuse('Model odwołuje się do innych plików. Zapisz go jako jeden plik .glb.');
  if (!gltf.nodes?.some((n) => n.name && PART_NAMES.has(n.name))) throw refuse('W modelu nie ma nazwanych części roweru.');
}
