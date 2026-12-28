import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PhotoStorage } from '../src/backend/bikeService';
import type { PhotoFiles } from './handler';

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Zdjęcia na dysku, poza katalogiem publicznym. Odczyt zawsze przechodzi przez kontrolę uprawnień. */
export function diskPhotos(dir: string): PhotoStorage & PhotoFiles {
  const safe = (id: string) => { if (!/^[\w-]{1,80}$/.test(id)) throw new Error('Nieprawidłowy identyfikator zdjęcia'); return id; };
  return {
    async save(id, image, thumbnail) {
      await mkdir(dir, { recursive: true });
      for (const [size, url] of [['image', image], ['thumbnail', thumbnail]] as const) {
        const m = /^data:([^;]+);base64,(.+)$/.exec(url)!;
        await writeFile(join(dir, `${safe(id)}-${size}.${EXT[m[1]!]}`), Buffer.from(m[2]!, 'base64'));
      }
      return { imageUrl: `/api/photos/${id}/image`, thumbnailUrl: `/api/photos/${id}/thumbnail` };
    },
    async read(id, size) {
      for (const [type, ext] of Object.entries(EXT)) {
        const body = await readFile(join(dir, `${safe(id)}-${size}.${ext}`)).catch(() => null);
        if (body) return { body: new Uint8Array(body), type };
      }
      return null;
    },
  };
}
