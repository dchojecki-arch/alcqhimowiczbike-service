/**
 * Podgląd Base44 dopisuje do każdego elementu JSX atrybuty edycyjne (`data-source-location`, `data-dynamic-content`).
 * React Three Fiber rozkłada nazwy z myślnikiem na właściwości obiektów sceny, więc pierwszy zapisywał `data` jako tekst,
 * a drugi przerywał scenę błędem. Dlatego `data` każdego obiektu sceny jest zawsze obiektem i przyjmuje te znaczniki bez szkody.
 */
import { BufferGeometry, Color, Material, Object3D, Texture } from 'three';

const values = new WeakMap<object, unknown>();
for (const { prototype } of [Object3D, Material, BufferGeometry, Color, Texture] as { prototype: object }[]) {
  if (Object.prototype.hasOwnProperty.call(prototype, 'data')) continue;
  Object.defineProperty(prototype, 'data', {
    configurable: true, enumerable: false,
    get(this: object) { if (!values.has(this)) values.set(this, {}); return values.get(this); },
    set(this: object, v: unknown) { values.set(this, v); },
  });
}
