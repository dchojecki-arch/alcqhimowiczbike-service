import { PHOTO_TYPES } from '../domain/entities';
import { ServiceError } from '../backend/errors';

const invalid = (m: string) => new ServiceError('INVALID', m);

function encode(source: ImageBitmap, max: number, quality: number): string {
  const k = Math.min(1, max / Math.max(source.width, source.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(source.width * k));
  c.height = Math.max(1, Math.round(source.height * k));
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}

/** Zmniejsza zdjęcie i tworzy miniaturę. Ponowne kodowanie usuwa też metadane, w tym lokalizację. */
export async function preparePhoto(file: File): Promise<{ image: string; thumbnail: string }> {
  if (!(PHOTO_TYPES as readonly string[]).includes(file.type)) throw invalid(`„${file.name}”: dozwolone są zdjęcia JPG, PNG i WebP.`);
  if (file.size > 40 * 1024 * 1024) throw invalid(`„${file.name}”: plik może mieć najwyżej 40 MB.`);
  const bitmap = await createImageBitmap(file).catch(() => { throw invalid(`„${file.name}”: nie udało się odczytać zdjęcia.`); });
  try { return { image: encode(bitmap, 1800, 0.84), thumbnail: encode(bitmap, 420, 0.78) }; } finally { bitmap.close(); }
}
