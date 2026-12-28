import type { z } from 'zod';
import {
  correctEntryInput, createEntryInput, PHOTO_MAX_BYTES, reportIssueInput, updateStatusInput, uploadPhotoInput,
  type Bicycle, type BicycleComponent, type BicycleModel, type BicycleOverview, type ComponentDetails, type ComponentIssue, type ComponentPhoto,
  type ComponentRecommendation, type ComponentSummary, type HistoryItem, type Permission, type ServiceBook, type ServiceHistoryEntry, type ServiceOrder, type Session, type User,
} from '../domain/entities';
import { getRegistryEntry, leafIds, requireRegistryEntry } from '../domain/registry';
import { needsAction, worstStatus, type ComponentStatus } from '../domain/status';
import { ServiceError } from './errors';
import { canAccessBicycle, hasPermission, permissionsFor } from './permissions';
import type { Store } from './store';

export interface PhotoStorage {
  /** Zapisuje obraz i zwraca adresy do odczytu. */
  save(photoId: string, image: string, thumbnail: string): Promise<{ imageUrl: string; thumbnailUrl: string }>;
}
export const inlinePhotoStorage: PhotoStorage = { save: async (_id, image, thumbnail) => ({ imageUrl: image, thumbnailUrl: thumbnail }) };

export interface ServiceDeps {
  store: Store;
  photos?: PhotoStorage;
  now?: () => Date;
  newId?: () => string;
  /** Adres manifestu dla danego modelu 3D albo null, gdy model nie istnieje. */
  resolveManifestUrl: (model3DId: string) => string | null;
}

/** Usuwa wpisy zastąpione korektą. */
export function currentVersions(rows: ServiceHistoryEntry[]): ServiceHistoryEntry[] {
  const superseded = new Set(rows.map((r) => r.supersedesId).filter(Boolean));
  return rows.filter((r) => !superseded.has(r.id));
}
/** Od najnowszego. Przy tej samej dacie decyduje kolejność pierwszego zapisu. */
const originalCreatedAt = (row: ServiceHistoryEntry, all: ServiceHistoryEntry[]): string => {
  let r = row;
  while (r.supersedesId) {
    const prev = all.find((x) => x.id === r.supersedesId);
    if (!prev) break;
    r = prev;
  }
  return r.createdAt;
};
export function newestFirst(rows: ServiceHistoryEntry[], all = rows): ServiceHistoryEntry[] {
  return [...rows].sort((a, b) => b.serviceDate.localeCompare(a.serviceDate) || originalCreatedAt(b, all).localeCompare(originalCreatedAt(a, all)));
}
/** Status wynika z najnowszego obowiązującego wpisu. Bez wpisów jest UNKNOWN. */
export const deriveStatus = (rows: ServiceHistoryEntry[]): ComponentStatus => newestFirst(currentVersions(rows), rows)[0]?.statusAfter ?? 'UNKNOWN';

export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) fields[i.path.join('.')] ??= i.message;
  throw new ServiceError('INVALID', 'Popraw zaznaczone pola.', fields);
}

const MAGIC: Record<string, (b: Uint8Array) => boolean> = {
  jpeg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  png: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  webp: (b) => String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP',
};
/** Sprawdza rozmiar i rzeczywistą sygnaturę pliku, a nie tylko deklarowany typ. */
function assertImage(dataUrl: string, field: string) {
  const [head, body] = dataUrl.split(',') as [string, string];
  if (body.length * 0.75 > PHOTO_MAX_BYTES) throw new ServiceError('INVALID', 'Zdjęcie jest za duże.', { [field]: 'Zdjęcie może mieć najwyżej 6 MB.' });
  const kind = head.slice('data:image/'.length, -';base64'.length);
  const bytes = Uint8Array.from(atob(body.slice(0, 24).padEnd(24, 'A')), (c) => c.charCodeAt(0));
  if (!MAGIC[kind]?.(bytes)) throw new ServiceError('INVALID', 'Plik nie jest zdjęciem.', { [field]: 'Zawartość pliku nie odpowiada jego typowi.' });
}

/**
 * Reguły serwisowe i autoryzacja. Działa na serwerze (server/index.ts), a w wersji demonstracyjnej
 * w pamięci przeglądarki. Każda metoda sama sprawdza uprawnienia użytkownika.
 */
export function createBikeService({ store, photos = inlinePhotoStorage, now = () => new Date(), newId = () => crypto.randomUUID(), resolveManifestUrl }: ServiceDeps) {
  const requirePermission = (user: User, p: Permission) => {
    if (!hasPermission(user, p)) throw new ServiceError('FORBIDDEN', 'Nie masz uprawnień do tej operacji.');
  };

  /** Cudzy rower daje ten sam błąd co nieistniejący, żeby nie ujawniać, że istnieje. */
  async function bicycleFor(user: User, bicycleId: string, db: Store = store): Promise<Bicycle> {
    requirePermission(user, 'bike:read');
    const b = await db.get('bicycles', bicycleId);
    if (!b || !canAccessBicycle(user, b)) throw new ServiceError('NOT_FOUND', 'Nie znaleziono roweru.');
    return b;
  }
  async function componentRow(bicycleId: string, componentId: string, db: Store = store): Promise<BicycleComponent> {
    const [row] = await db.find('components', { bicycleId, componentRegistryId: componentId });
    if (!row) throw new ServiceError('NOT_FOUND', 'Ten rower nie ma takiej części.');
    return row;
  }
  const audit = (db: Store, user: User, action: string, entity: string, entityId: string, detail: string) =>
    db.insert('audit', { id: newId(), at: now().toISOString(), actorId: user.id, action, entity, entityId, detail });

  function summarize(rows: BicycleComponent[], issues: ComponentIssue[]): ComponentSummary[] {
    const status = new Map(rows.map((r) => [r.componentRegistryId, r.status]));
    return rows.map((component) => {
      const ids = [...new Set([component.componentRegistryId, ...leafIds(component.componentRegistryId)])];
      return {
        component,
        effectiveStatus: worstStatus(ids.flatMap((i) => status.get(i) ?? [])),
        openIssues: issues.filter((i) => i.status === 'OPEN' && ids.includes(i.componentId)).length,
      };
    });
  }

  async function historyItems(bicycleId: string, componentIds: string[] | null): Promise<HistoryItem[]> {
    const [all, allPhotos, orders] = await Promise.all([store.find('history', { bicycleId }), store.find('photos', { bicycleId }), store.find('orders', { bicycleId })]);
    const rows = componentIds ? all.filter((r) => componentIds.includes(r.componentId)) : all;
    const byId = new Map(rows.map((r) => [r.id, r]));
    return newestFirst(currentVersions(rows), rows).map((row) => {
      const previousVersions: ServiceHistoryEntry[] = [];
      for (let p = row.supersedesId; p; ) {
        const prev = byId.get(p);
        if (!prev) break;
        previousVersions.push(prev);
        p = prev.supersedesId;
      }
      const versionIds = [row.id, ...previousVersions.map((v) => v.id)];
      return {
        ...row, previousVersions,
        photos: allPhotos.filter((p) => p.historyEntryId && versionIds.includes(p.historyEntryId)),
        order: orders.find((o) => o.id === row.serviceOrderId) ?? null,
      };
    });
  }
  /** Zespół pokazuje także historię swoich części. */
  const scope = (componentId: string) => [...new Set([componentId, ...leafIds(componentId)])];

  async function refreshStatus(db: Store, bicycleId: string, componentId: string) {
    const row = await componentRow(bicycleId, componentId, db);
    const status = deriveStatus(await db.find('history', { bicycleId, componentId }));
    await db.update('components', row.id, { status });
    return status;
  }

  /** Zamyka stare zalecenia części i tworzy nowe na podstawie ostatniego wpisu. */
  async function refreshRecommendations(db: Store, entry: ServiceHistoryEntry, custom: string | null) {
    for (const r of await db.find('recommendations', { bicycleId: entry.bicycleId, componentId: entry.componentId, status: 'OPEN' }))
      await db.update('recommendations', r.id, { status: 'DONE' });
    const reg = requireRegistryEntry(entry.componentId);
    const base = { bicycleId: entry.bicycleId, componentId: entry.componentId, status: 'OPEN' as const, sourceEntryId: entry.id, createdAt: now().toISOString() };
    const urgent = needsAction(entry.statusAfter);
    if (urgent) {
      const plan = {
        ATTENTION: { text: `Sprawdź ponownie: ${reg.displayName.toLowerCase()}.`, priority: 'MEDIUM' as const, months: 1 },
        WORN: { text: `Zaplanuj wymianę: ${reg.displayName.toLowerCase()}.`, priority: 'HIGH' as const, months: 0 },
        REPAIR: { text: `Napraw przed dalszą jazdą: ${reg.displayName.toLowerCase()}.`, priority: 'HIGH' as const, months: 0 },
      }[entry.statusAfter as 'ATTENTION' | 'WORN' | 'REPAIR'];
      await db.insert('recommendations', { ...base, id: newId(), recommendation: custom || plan.text, dueDate: addMonths(entry.serviceDate, plan.months), dueMileage: null, priority: plan.priority });
      return;
    }
    if (custom || reg.serviceInterval)
      await db.insert('recommendations', {
        ...base, id: newId(), recommendation: custom || `Kontrola okresowa: ${reg.displayName.toLowerCase()}.`,
        dueDate: reg.serviceInterval ? addMonths(entry.serviceDate, reg.serviceInterval.months) : null,
        dueMileage: reg.serviceInterval?.km ? entry.mileage + reg.serviceInterval.km : null, priority: 'LOW',
      });
  }

  return {
    getSession(user: User): Session {
      return { user, permissions: permissionsFor(user.role) };
    },

    async listBicycles(user: User): Promise<BicycleOverview[]> {
      requirePermission(user, 'bike:read');
      const all = (await store.find('bicycles', {})).filter((b) => canAccessBicycle(user, b));
      return Promise.all(all.map(async (bicycle) => ({ bicycle, customerName: (await store.get('customers', bicycle.customerId))?.name ?? '' })));
    },

    async getBicycleModel(user: User, bicycleId: string): Promise<BicycleModel> {
      const b = await bicycleFor(user, bicycleId);
      return { bicycleId, model3DId: b.model3DId, manifestUrl: b.model3DId ? resolveManifestUrl(b.model3DId) : null };
    },

    async getBicycleComponents(user: User, bicycleId: string): Promise<ComponentSummary[]> {
      await bicycleFor(user, bicycleId);
      const rows = (await store.find('components', { bicycleId })).filter((r) => getRegistryEntry(r.componentRegistryId));
      return summarize(rows, await store.find('issues', { bicycleId }));
    },

    async getComponentDetails(user: User, bicycleId: string, componentId: string): Promise<ComponentDetails> {
      await bicycleFor(user, bicycleId);
      const component = await componentRow(bicycleId, componentId);
      const [rows, issues, recs, items] = await Promise.all([
        store.find('components', { bicycleId }), store.find('issues', { bicycleId }), store.find('recommendations', { bicycleId, status: 'OPEN' }), historyItems(bicycleId, scope(componentId)),
      ]);
      const summaries = summarize(rows.filter((r) => getRegistryEntry(r.componentRegistryId)), issues);
      const done = items.filter((i) => i.serviceType !== 'STATUS_CHANGE');
      const last = (t: string) => done.find((i) => i.serviceType === t)?.serviceDate ?? null;
      const due = recs.filter((r) => scope(componentId).includes(r.componentId) && (r.dueDate || r.dueMileage !== null));
      const dates = due.flatMap((r) => r.dueDate ?? []).sort();
      const kms = due.flatMap((r) => r.dueMileage ?? []).sort((a, b) => a - b);
      return {
        component, effectiveStatus: summaries.find((s) => s.component.id === component.id)!.effectiveStatus,
        parts: componentId === leafIds(componentId)[0] ? [] : summaries.filter((s) => leafIds(componentId).includes(s.component.componentRegistryId)),
        lastServiceDate: done[0]?.serviceDate ?? null, lastInspectionDate: last('INSPECTION'), lastReplacementDate: last('REPLACEMENT'),
        mileageAtLastEntry: items[0]?.mileage ?? null,
        repairCount: done.filter((i) => i.serviceType === 'REPAIR').length, replacementCount: done.filter((i) => i.serviceType === 'REPLACEMENT').length,
        nextInspection: due.length ? { date: dates[0] ?? null, mileage: kms[0] ?? null } : null,
        issues: issues.filter((i) => scope(componentId).includes(i.componentId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      };
    },

    async getComponentHistory(user: User, bicycleId: string, componentId: string): Promise<HistoryItem[]> {
      await bicycleFor(user, bicycleId);
      await componentRow(bicycleId, componentId);
      return historyItems(bicycleId, scope(componentId));
    },

    async getComponentPhotos(user: User, bicycleId: string, componentId: string): Promise<ComponentPhoto[]> {
      await bicycleFor(user, bicycleId);
      await componentRow(bicycleId, componentId);
      const ids = scope(componentId);
      return (await store.find('photos', { bicycleId })).filter((p) => ids.includes(p.componentId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async getComponentRecommendations(user: User, bicycleId: string, componentId: string | null): Promise<ComponentRecommendation[]> {
      await bicycleFor(user, bicycleId);
      const ids = componentId ? scope(componentId) : null;
      const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
      return (await store.find('recommendations', { bicycleId, status: 'OPEN' }))
        .filter((r) => !ids || ids.includes(r.componentId))
        .sort((a, b) => rank[a.priority] - rank[b.priority] || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
    },

    async listServiceOrders(user: User, bicycleId: string): Promise<ServiceOrder[]> {
      await bicycleFor(user, bicycleId);
      return (await store.find('orders', { bicycleId })).sort((a, b) => b.openedAt.localeCompare(a.openedAt));
    },

    async getServiceBook(user: User, bicycleId: string): Promise<ServiceBook> {
      const bicycle = await bicycleFor(user, bicycleId);
      const [components, entries, recommendations, orders, customer] = await Promise.all([
        this.getBicycleComponents(user, bicycleId), historyItems(bicycleId, null), this.getComponentRecommendations(user, bicycleId, null),
        this.listServiceOrders(user, bicycleId), store.get('customers', bicycle.customerId),
      ]);
      return { bicycle, customerName: customer?.name ?? '', components, entries, recommendations, orders, generatedAt: now().toISOString() };
    },

    /** Zapis wpisu aktualizuje w jednej transakcji historię, status, zalecenia, zgłoszenia i przebieg roweru. */
    async createComponentServiceEntry(user: User, raw: unknown): Promise<ServiceHistoryEntry> {
      requirePermission(user, 'entry:create');
      const input = parse(createEntryInput, raw);
      return store.transaction(async (tx) => {
        const bicycle = await bicycleFor(user, input.bicycleId, tx);
        const component = await componentRow(input.bicycleId, input.componentId, tx);
        if (!requireRegistryEntry(input.componentId).serviceable) throw new ServiceError('INVALID', 'Ta część nie podlega serwisowi.');
        const today = now().toISOString().slice(0, 10);
        if (input.serviceDate > addDays(today, 1)) throw new ServiceError('INVALID', 'Popraw zaznaczone pola.', { serviceDate: 'Data nie może być z przyszłości.' });
        await assertOrder(tx, input.bicycleId, input.serviceOrderId);
        await assertMileage(tx, input.bicycleId, input.serviceDate, input.mileage, null);

        const stamp = now().toISOString();
        const entry: ServiceHistoryEntry = {
          id: newId(), bicycleId: input.bicycleId, componentId: input.componentId, serviceOrderId: input.serviceOrderId,
          serviceDate: input.serviceDate, serviceType: input.serviceType, description: input.description, mileage: input.mileage,
          technicianId: user.id, technicianName: user.name, statusBefore: component.status, statusAfter: input.statusAfter, cost: input.cost,
          replacedParts: input.replacedParts, documentUrl: null, approvedAt: stamp, createdAt: stamp, revision: 1, supersedesId: null, correctionReason: null,
        };
        const newest = newestFirst(currentVersions(await tx.find('history', { bicycleId: input.bicycleId, componentId: input.componentId })))[0];
        await tx.insert('history', entry);
        await refreshStatus(tx, input.bicycleId, input.componentId);
        // Uzupełnienie starszego wpisu nie może cofnąć danych montażowych ani zaleceń.
        if (!newest || entry.serviceDate >= newest.serviceDate) {
          await refreshRecommendations(tx, entry, input.recommendation);
          const fitted = input.serviceType === 'REPLACEMENT' ? input.replacedParts[0] : undefined;
          if (fitted) await tx.update('components', component.id, { manufacturer: fitted.manufacturer, model: fitted.model, catalogNumber: fitted.catalogNumber, serialNumber: null, installationDate: input.serviceDate, mileageAtInstallation: input.mileage });
        }
        if (input.mileage > bicycle.mileage) await tx.update('bicycles', bicycle.id, { mileage: input.mileage });
        for (const issueId of input.resolvedIssueIds) {
          const issue = await tx.get('issues', issueId);
          if (!issue || issue.bicycleId !== input.bicycleId || !scope(input.componentId).includes(issue.componentId)) throw new ServiceError('INVALID', 'Zgłoszenie nie dotyczy tej części.');
          await tx.update('issues', issueId, { status: 'RESOLVED', resolvedByEntryId: entry.id });
        }
        await audit(tx, user, 'entry.create', 'history', entry.id, `${component.status} -> ${entry.statusAfter}`);
        return entry;
      });
    },

    /** Korekta nie zmienia starego wpisu. Dopisuje nową wersję z powodem i autorem. */
    async correctServiceEntry(user: User, raw: unknown): Promise<ServiceHistoryEntry> {
      requirePermission(user, 'entry:correct');
      const input = parse(correctEntryInput, raw);
      return store.transaction(async (tx) => {
        const old = await tx.get('history', input.entryId);
        if (!old) throw new ServiceError('NOT_FOUND', 'Nie znaleziono wpisu.');
        await bicycleFor(user, old.bicycleId, tx);
        if ((await tx.find('history', { supersedesId: old.id })).length) throw new ServiceError('CONFLICT', 'Ten wpis ma już nowszą wersję. Odśwież historię.');
        const changes = Object.fromEntries(Object.entries(input.changes).filter(([k, v]) => v !== undefined && v !== old[k as keyof ServiceHistoryEntry]));
        if (!Object.keys(changes).length) throw new ServiceError('INVALID', 'Korekta niczego nie zmienia.');
        const next: ServiceHistoryEntry = { ...old, ...changes, id: newId(), revision: old.revision + 1, supersedesId: old.id, correctionReason: input.reason, technicianId: user.id, technicianName: user.name, createdAt: now().toISOString(), approvedAt: now().toISOString() };
        if (next.serviceDate > addDays(now().toISOString().slice(0, 10), 1)) throw new ServiceError('INVALID', 'Popraw zaznaczone pola.', { serviceDate: 'Data nie może być z przyszłości.' });
        await assertMileage(tx, old.bicycleId, next.serviceDate, next.mileage, old.id);
        await tx.insert('history', next);
        const rows = await tx.find('history', { bicycleId: old.bicycleId, componentId: old.componentId });
        await refreshStatus(tx, old.bicycleId, old.componentId);
        if (newestFirst(currentVersions(rows), rows)[0]?.id === next.id && ('statusAfter' in changes || 'serviceDate' in changes || 'mileage' in changes)) await refreshRecommendations(tx, next, null);
        const bikeRows = currentVersions(await tx.find('history', { bicycleId: old.bicycleId }));
        const bicycle = await tx.get('bicycles', old.bicycleId);
        const highest = Math.max(...bikeRows.map((r) => r.mileage));
        // Jeżeli przebieg roweru pochodził z poprawianego wpisu, trzeba go przeliczyć.
        if (bicycle && (bicycle.mileage === old.mileage || highest > bicycle.mileage)) await tx.update('bicycles', bicycle.id, { mileage: highest });
        await audit(tx, user, 'entry.correct', 'history', next.id, `Zastępuje ${old.id}. Powód: ${input.reason}. Pola: ${Object.keys(changes).join(', ')}`);
        return next;
      });
    },

    /** Zmiana statusu bez usługi też zostaje w historii części. */
    async updateComponentStatus(user: User, raw: unknown): Promise<BicycleComponent> {
      requirePermission(user, 'status:update');
      const input = parse(updateStatusInput, raw);
      return store.transaction(async (tx) => {
        const bicycle = await bicycleFor(user, input.bicycleId, tx);
        const component = await componentRow(input.bicycleId, input.componentId, tx);
        if (component.status === input.status) throw new ServiceError('INVALID', 'Część ma już ten status.');
        const stamp = now().toISOString();
        const entry: ServiceHistoryEntry = {
          id: newId(), bicycleId: input.bicycleId, componentId: input.componentId, serviceOrderId: null, serviceDate: stamp.slice(0, 10), serviceType: 'STATUS_CHANGE',
          description: input.reason, mileage: bicycle.mileage, technicianId: user.id, technicianName: user.name, statusBefore: component.status, statusAfter: input.status,
          cost: null, replacedParts: [], documentUrl: null, approvedAt: stamp, createdAt: stamp, revision: 1, supersedesId: null, correctionReason: null,
        };
        await tx.insert('history', entry);
        await refreshStatus(tx, input.bicycleId, input.componentId);
        await refreshRecommendations(tx, entry, null);
        await audit(tx, user, 'status.update', 'components', component.id, `${component.status} -> ${input.status}: ${input.reason}`);
        return componentRow(input.bicycleId, input.componentId, tx);
      });
    },

    async uploadComponentPhoto(user: User, raw: unknown): Promise<ComponentPhoto> {
      requirePermission(user, 'photo:upload');
      const input = parse(uploadPhotoInput, raw);
      assertImage(input.image, 'image');
      assertImage(input.thumbnail, 'thumbnail');
      return store.transaction(async (tx) => {
        await bicycleFor(user, input.bicycleId, tx);
        await componentRow(input.bicycleId, input.componentId, tx);
        await assertOrder(tx, input.bicycleId, input.serviceOrderId);
        if (input.historyEntryId) {
          const e = await tx.get('history', input.historyEntryId);
          if (!e || e.bicycleId !== input.bicycleId || e.componentId !== input.componentId) throw new ServiceError('INVALID', 'Wpis nie dotyczy tej części.');
        }
        const id = newId();
        const urls = await photos.save(id, input.image, input.thumbnail);
        const { image: _i, thumbnail: _t, ...meta } = input;
        const photo: ComponentPhoto = { id, ...meta, ...urls, createdAt: now().toISOString(), authorId: user.id, authorName: user.name };
        await tx.insert('photos', photo);
        await audit(tx, user, 'photo.upload', 'photos', id, `${input.componentId} ${input.category}`);
        return photo;
      });
    },

    /** Zgłoszenie nie zmienia statusu części. O statusie decyduje serwisant. */
    async reportIssue(user: User, raw: unknown): Promise<ComponentIssue> {
      requirePermission(user, 'issue:create');
      const input = parse(reportIssueInput, raw);
      return store.transaction(async (tx) => {
        await bicycleFor(user, input.bicycleId, tx);
        await componentRow(input.bicycleId, input.componentId, tx);
        const issue: ComponentIssue = { id: newId(), ...input, status: 'OPEN', reportedById: user.id, reportedByName: user.name, createdAt: now().toISOString(), resolvedByEntryId: null };
        await tx.insert('issues', issue);
        await audit(tx, user, 'issue.create', 'issues', issue.id, input.kind);
        return issue;
      });
    },

    /** Dostęp do pliku zdjęcia (używa go serwer HTTP). */
    async assertPhotoAccess(user: User, photoId: string): Promise<void> {
      const p = await store.get('photos', photoId);
      if (!p) throw new ServiceError('NOT_FOUND', 'Nie znaleziono zdjęcia.');
      await bicycleFor(user, p.bicycleId);
    },
  };

  async function assertOrder(db: Store, bicycleId: string, orderId: string | null) {
    if (!orderId) return;
    const o = await db.get('orders', orderId);
    if (!o || o.bicycleId !== bicycleId) throw new ServiceError('INVALID', 'Popraw zaznaczone pola.', { serviceOrderId: 'Zlecenie nie dotyczy tego roweru.' });
  }

  /** Przebieg musi pasować do sąsiednich wpisów w czasie. */
  async function assertMileage(db: Store, bicycleId: string, date: string, km: number, ignoreId: string | null) {
    const rows = currentVersions(await db.find('history', { bicycleId })).filter((r) => r.id !== ignoreId);
    const min = Math.max(0, ...rows.filter((r) => r.serviceDate < date).map((r) => r.mileage));
    const max = Math.min(Infinity, ...rows.filter((r) => r.serviceDate > date).map((r) => r.mileage));
    if (km < min) throw new ServiceError('INVALID', 'Popraw zaznaczone pola.', { mileage: `Wcześniejszy wpis ma już przebieg ${min} km.` });
    if (km > max) throw new ServiceError('INVALID', 'Popraw zaznaczone pola.', { mileage: `Późniejszy wpis ma przebieg ${max} km.` });
  }
}

function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export type BikeService = ReturnType<typeof createBikeService>;
