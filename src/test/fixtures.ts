import { readFile } from 'node:fs/promises';
import { createBikeService, type PhotoStorage } from '../backend/bikeService';
import { MemoryStore, type Store } from '../backend/store';
import type { CreateEntryInput, User } from '../domain/entities';
import { buildDemoSnapshot, DEMO_USERS } from '../data/demo';
import { MODEL_DATA_PREFIX } from '../domain/shop';

export const TECH: User = DEMO_USERS.technician;
export const CLIENT: User = DEMO_USERS.client;
export const NOW = new Date('2026-12-20T10:00:00Z');
/** Najmniejszy poprawny PNG. */
export const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** Model z repozytorium w roli modelu wykonanego dla klienta. */
export const MODEL_FILE = 'public/models/bicycles/full-suspension-bike/model.glb';
export const modelData = async () => MODEL_DATA_PREFIX + (await readFile(MODEL_FILE)).toString('base64');

export const entry = (patch: Partial<CreateEntryInput> = {}): CreateEntryInput => ({
  bicycleId: 'bic_mtb', componentId: 'cassette', serviceOrderId: 'ord_mtb5', serviceDate: '2026-12-20', serviceType: 'REPLACEMENT', description: 'Wymiana kasety.', mileage: 2900, statusAfter: 'REPLACED',
  cost: 28900, replacedParts: [{ name: 'Kaseta', manufacturer: 'Shimano', model: 'CS-M6100', catalogNumber: 'ABC' }], recommendation: null, resolvedIssueIds: [], approved: true, ...patch,
});
export const memoryStore = async (): Promise<Store & Pick<MemoryStore, 'snapshot'>> => new MemoryStore(await buildDemoSnapshot([], NOW));
export function serviceOn(store: Store, now = () => NOW, photos?: PhotoStorage) {
  return createBikeService({ store, now, photos, passwordIterations: 1000, resolveManifestUrl: (id) => (id === 'missing' ? null : `/models/${id}/manifest.json`) });
}
