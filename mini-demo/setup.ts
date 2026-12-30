import { models } from 'virtual:mini-demo-assets';

/** Dzień, na który napisano historię demonstracyjną. Wszystkie jej daty przesuwają się o tyle dni, ile minęło od niego. */
const WRITTEN = Date.parse('2026-12-30T00:00:00Z');
const DAY = 86_400_000;
const shift = Math.floor((Date.now() - WRITTEN) / DAY) * DAY;
globalThis.__d = (iso) => new Date(Date.parse(iso) + shift).toISOString().slice(0, iso.length === 10 ? 10 : undefined);

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const unpack = (b64: string) => new Response(new Blob([bytes(b64)]).stream().pipeThrough(new DecompressionStream('gzip')));

/** Adres, pod którym aplikacja szuka modeli. Nic pod nim nie istnieje: pliki są w tym samym HTML. */
export const MODEL_BASE = 'https://demo.invalid/';
/** Demo nie wysyła żadnego zapytania do sieci. Wszystko spoza pliku kończy się błędem. */
globalThis.fetch = async (input) => {
  const url = input instanceof Request ? input.url : String(input);
  const found = /\/models\/bicycles\/([^/]+)\/([^/?]+)$/.exec(url);
  const model = found && models[found[1]!];
  if (model) {
    if (found[2] === 'manifest.json') return new Response(model.manifest);
    if (found[2] === 'schematic.json') return new Response(model.schematic);
    if (found[2] === 'model.glb') return unpack(model.glb);
  }
  const data = /^data:[^,]*;base64,(.*)$/s.exec(url);
  if (data) return new Response(bytes(data[1]!));
  return new Response(null, { status: 404 });
};
