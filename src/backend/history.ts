import type { ServiceHistoryEntry } from '../domain/entities';

/** Usuwa wpisy zastąpione korektą. */
export function currentVersions(rows: ServiceHistoryEntry[]): ServiceHistoryEntry[] {
  const superseded = new Set(rows.map((r) => r.supersedesId).filter(Boolean));
  return rows.filter((r) => !superseded.has(r.id));
}
