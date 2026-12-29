import type { Object3D } from 'three';
import { COMPONENT_REGISTRY, type RegistryEntry } from '../domain/registry';
import type { Hotspot, ModelManifest } from './manifest';

export type Binding =
  | { kind: 'mesh'; nodes: Object3D[] }
  | { kind: 'hotspot'; hotspot: Hotspot };

export interface Resolution {
  bindings: Map<string, Binding>;
  /** Części z manifestu, których nie udało się odnaleźć w pliku. */
  missing: string[];
  /** Węzły z siatką bez przypisania do części. Są widoczne, ale nieklikalne. */
  unassigned: string[];
}

/** GLTFLoader usuwa z nazw kropki, dwukropki i nawiasy oraz zamienia spacje na podkreślenia. */
export const normalizeName = (name: string) => name.replace(/\s/g, '_').replace(/[[\].:/]/g, '');

const hasMesh = (o: Object3D) => { let found = false; o.traverse((c) => { if ('isMesh' in c) found = true; }); return found; };

/**
 * Łączy componentId z geometrią. Kolejność: manifest modelu, nazwy z rejestru, hotspot.
 * Gdy nic nie pasuje, część pozostaje niepowiązana. Nigdy nie zgadujemy.
 */
export function resolveComponents(root: Object3D, manifest: ModelManifest, registry: readonly RegistryEntry[] = COMPONENT_REGISTRY): Resolution {
  const byName = new Map<string, Object3D[]>();
  root.traverse((o) => {
    if (!o.name) return;
    const key = normalizeName(o.name);
    byName.set(key, [...(byName.get(key) ?? []), o]);
  });
  const claimed = new Set<Object3D>();
  const bindings = new Map<string, Binding>();
  const missing: string[] = [];

  for (const entry of registry) {
    if (entry.children) continue;
    const declared = manifest.components[entry.componentId];
    const names = declared?.meshes ?? (declared?.hotspot ? [] : entry.meshNames);
    const found = [...new Set(names.flatMap((n) => byName.get(normalizeName(n)) ?? []))].filter((o) => !claimed.has(o) && hasMesh(o));
    // Gdy pasuje i węzeł nadrzędny, i jego dziecko, wystarczy nadrzędny.
    const nodes = found.filter((o) => !found.some((p) => p !== o && isAncestor(p, o)));
    if (nodes.length) {
      nodes.forEach((n) => claimed.add(n));
      bindings.set(entry.componentId, { kind: 'mesh', nodes });
    } else if (declared?.hotspot) bindings.set(entry.componentId, { kind: 'hotspot', hotspot: declared.hotspot });
    else if (declared) missing.push(entry.componentId);
  }

  const unassigned: string[] = [];
  root.traverse((o) => {
    if (!('isMesh' in o)) return;
    for (let p: Object3D | null = o; p; p = p.parent) if (claimed.has(p)) return;
    unassigned.push(o.name);
  });
  return { bindings, missing, unassigned };
}

function isAncestor(a: Object3D, b: Object3D) {
  for (let p = b.parent; p; p = p.parent) if (p === a) return true;
  return false;
}
