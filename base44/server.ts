import type { PhotoStorage } from '../src/backend/bikeService';
import { createAuth } from '../src/backend/auth';
import { createBikeService } from '../src/backend/bikeService';
import { ServiceError } from '../src/backend/errors';
import { modelManifestUrl } from '../src/domain/registry';
import { createHandler, type PhotoFiles } from '../server/handler';
import { Base44Store, type Entities } from './store';

/** Pod tym adresem Base44 wpuszcza klientów serwisu, którzy nie mają konta Base44. Dostęp sprawdza nasze logowanie. */
export const API_BASE = '/api/public-routes/serwis';

interface Files {
  UploadPrivateFile(input: { file: File }): Promise<{ file_uri: string }>;
  CreateFileSignedUrl(input: { file_uri: string; expires_in: number }): Promise<{ signed_url: string }>;
}
/** Część klienta SDK Base44, z której korzysta serwer. */
export interface Platform {
  asServiceRole: { entities: Entities; integrations: { Core: Files } };
  auth: { me(): Promise<{ role?: string; full_name?: string } | null> };
}

/** Zapisujemy tylko trzy formaty, więc typ czytamy z początku pliku, a nie z nagłówka magazynu. */
const imageType = (b: Uint8Array) => (b[0] === 0xff ? 'image/jpeg' : b[0] === 0x89 ? 'image/png' : 'image/webp');

/** Zdjęcia i modele w prywatnym magazynie Base44. Przeglądarka nigdy nie dostaje ich adresu, tylko plik po kontroli uprawnień. */
export function privatePhotos(entities: Entities, files: Files, download: typeof fetch = (...a) => fetch(...a)): PhotoStorage & PhotoFiles {
  async function upload(name: string, dataUrl: string) {
    const comma = dataUrl.indexOf(','), type = dataUrl.slice(5, dataUrl.indexOf(';')), body = dataUrl.slice(comma + 1);
    const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    return (await files.UploadPrivateFile({ file: new File([bytes], `${name}.${type === 'model/gltf-binary' ? 'glb' : type.split('/')[1]}`, { type }) })).file_uri;
  }
  async function fetched(uri: unknown) {
    const { signed_url } = await files.CreateFileSignedUrl({ file_uri: String(uri), expires_in: 60 });
    const r = await download(signed_url);
    if (!r.ok) throw new Error(`Magazyn plików odpowiedział ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  }
  return {
    async saveModel(bicycleId, fileId, file) {
      await entities.ModelFile!.bulkCreate([{ key: fileId, file: await upload(fileId, file) }]);
      return `${API_BASE}/models/${bicycleId}/${fileId}`;
    },
    async readModel(fileId) {
      const { items: [row] } = await entities.ModelFile!.filter({ key: fileId }, { limit: 1 });
      return row ? fetched(row.file) : null;
    },
    async save(id, image, thumbnail) {
      const [large, small] = await Promise.all([upload(id, image), upload(`${id}-s`, thumbnail)]);
      await entities.PhotoFile!.bulkCreate([{ key: id, image: large, thumbnail: small }]);
      return { imageUrl: `${API_BASE}/photos/${id}/image`, thumbnailUrl: `${API_BASE}/photos/${id}/thumbnail` };
    },
    async read(id, size) {
      const { items: [row] } = await entities.PhotoFile!.filter({ key: id }, { limit: 1 });
      if (!row) return null;
      const body = await fetched(row[size]);
      return { body, type: imageType(body) };
    },
  };
}

const HOUR = 3_600_000;
let remindedAt = 0;

/** Obsługuje jedno żądanie. Base44 nie ma stałego procesu, więc każde żądanie składa serwis od nowa. */
export async function handleRequest(request: Request, platform: Platform): Promise<Response> {
  const { entities, integrations } = platform.asServiceRole;
  const store = new Base44Store(entities), photos = privatePhotos(entities, integrations.Core);
  const service = createBikeService({ store, photos, resolveManifestUrl: modelManifestUrl('/') });
  const handle = createHandler({
    service, photos, auth: createAuth({ store }), secureCookies: true, base: API_BASE,
    // Edytor Base44 pokazuje aplikację w ramce z innej domeny, a wtedy ciasteczko Strict nie działa.
    sameSite: 'None; Partitioned',
    async owner() {
      const user = await platform.auth.me().catch((e: { status?: number }) => { if (e.status === 401) return null; throw e; });
      if (!user) return null;
      if (user.role !== 'admin') throw new ServiceError('FORBIDDEN', 'To konto Base44 nie jest kontem właściciela tej aplikacji.');
      return { name: user.full_name ?? '' };
    },
  });
  // Przypomnienia o jutrzejszych wizytach powstają przy zaglądaniu do powiadomień, najwyżej raz na godzinę.
  if (request.method === 'GET' && request.url.endsWith('/notifications') && Date.now() - remindedAt > HOUR) {
    remindedAt = Date.now();
    await service.remindVisits().catch((e: unknown) => { remindedAt = 0; console.error(e); });
  }
  return handle(request);
}

export interface Call { method: 'GET' | 'POST'; path: string; body?: string; session?: string; handOver?: boolean }
export interface CallResult { status: number; body: string; cookie: string | null; session?: string }

/**
 * Wywołanie z aplikacji przez funkcję serwerową Base44. Podgląd Base44 nie przepuszcza zapisów na adresy API, a funkcje serwerowe tak.
 * Z prawdziwego żądania bierzemy tylko to, czego potrzebuje nasze logowanie i ochrona przed obcą stroną.
 */
export async function handleCall(incoming: Request, call: Call, platform: Platform): Promise<CallResult> {
  const headers = new Headers();
  for (const name of ['content-type', 'sec-fetch-site']) { const v = incoming.headers.get(name); if (v) headers.set(name, v); }
  const cookie = call.session ? `bike_session=${call.session}` : /(?:^|;\s*)(bike_session=[0-9a-f]{64})(?:;|$)/.exec(incoming.headers.get('cookie') ?? '')?.[1];
  if (cookie) headers.set('cookie', cookie);
  const request = new Request(new URL(API_BASE + call.path, incoming.url), { method: call.method, headers, ...(call.method === 'POST' ? { body: call.body ?? '{}' } : {}) });
  const response = await handleRequest(request, platform), set = response.headers.get('set-cookie');
  // Token sesji trafia do kodu strony tylko na jej prośbę, przy samym logowaniu i gdy przeglądarka blokuje ciasteczka.
  const session = call.handOver ? /^bike_session=([0-9a-f]{64});/.exec(set ?? '')?.[1] : undefined;
  return { status: response.status, body: await response.text(), cookie: session ? null : set, ...(session ? { session } : {}) };
}
