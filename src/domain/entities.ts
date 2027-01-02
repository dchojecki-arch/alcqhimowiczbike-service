import { z } from 'zod';
import { componentStatusSchema, DIAGNOSIS_STATUSES } from './status';

export const id = z.string().min(1).max(80);
/** Data kalendarzowa RRRR-MM-DD, bez strefy czasowej. */
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Podaj datę w formacie RRRR-MM-DD').refine((v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}, 'Taka data nie istnieje');
/** Dziewięć cyfr dostaje polski prefiks. */
export const phone = z.string().trim().transform((s) => s.replace(/[\s()-]/g, '').replace(/^00/, '+').replace(/^(?=\d{9}$)/, '+48')).pipe(z.string().regex(/^\+\d{9,15}$/, 'Podaj numer, na przykład 600 100 200')).nullable();
export const timestamp = z.string().datetime();
export const mileage = z.number().int('Podaj pełne kilometry').min(0, 'Przebieg nie może być ujemny').max(1_000_000);
/** Kwoty trzymamy w groszach, żeby uniknąć błędów zaokrągleń. */
export const money = z.number().int().min(0, 'Koszt nie może być ujemny').max(100_000_000);

export const ROLES = ['client', 'technician'] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

export const PERMISSIONS = ['bike:read', 'issue:create', 'entry:create', 'entry:correct', 'status:update', 'photo:upload', 'recommendation:manage',
  'estimate:write', 'estimate:decide', 'component:edit', 'shop:manage', 'booking:request', 'passport:order', 'model:order', 'workshop:manage'] as const;
export const permissionSchema = z.enum(PERMISSIONS);
export type Permission = z.infer<typeof permissionSchema>;

export const userSchema = z.object({ id, name: z.string(), role: roleSchema, customerId: id.nullable() });
export type User = z.infer<typeof userSchema>;

export const sessionSchema = z.object({ user: userSchema, permissions: z.array(permissionSchema) });
export type Session = z.infer<typeof sessionSchema>;

/** Kontakt jest dobrowolny. Bez niego klient dostaje powiadomienia tylko w aplikacji. */
/** `number` jest loginem klienta. */
export const customerSchema = z.object({ id, number: z.string(), name: z.string(), phone: z.string().nullable(), email: z.string().nullable() });
export type Customer = z.infer<typeof customerSchema>;

export const BICYCLE_TYPES = ['road-bike', 'gravel-bike', 'mountain-bike', 'full-suspension-bike', 'trekking-bike', 'city-bike', 'ebike'] as const;
export const bicycleTypeSchema = z.enum(BICYCLE_TYPES);
export type BicycleType = z.infer<typeof bicycleTypeSchema>;
export const BICYCLE_TYPE_LABELS: Record<BicycleType, string> = {
  'road-bike': 'Rower szosowy', 'gravel-bike': 'Rower gravelowy', 'mountain-bike': 'Rower górski sztywny', 'full-suspension-bike': 'Rower górski full',
  'trekking-bike': 'Rower trekkingowy', 'city-bike': 'Rower miejski', ebike: 'Rower elektryczny',
};

export const bicycleSchema = z.object({
  id, customerId: id,
  /** Numer wydany przez serwis. Klient loguje się nim do aplikacji, więc nie trafia do paszportu dla kupującego. */
  number: z.string(),
  brand: z.string(), model: z.string(), type: bicycleTypeSchema,
  serialNumber: z.string().nullable(), frameNumber: z.string().nullable(),
  year: z.number().int().nullable(), mileage, model3DId: id.nullable(),
});
export type Bicycle = z.infer<typeof bicycleSchema>;

export const bicycleComponentSchema = z.object({
  id, bicycleId: id, componentRegistryId: id,
  manufacturer: z.string().nullable(), model: z.string().nullable(), catalogNumber: z.string().nullable(), serialNumber: z.string().nullable(),
  installationDate: isoDate.nullable(), mileageAtInstallation: mileage.nullable(),
  /** Pole pochodne: ustawia je wyłącznie backend na podstawie historii. */
  status: componentStatusSchema,
  specifications: z.record(z.string(), z.string()),
});
export type BicycleComponent = z.infer<typeof bicycleComponentSchema>;

export const serviceOrderSchema = z.object({
  id, bicycleId: id, number: z.string(), title: z.string(), openedAt: isoDate, status: z.enum(['OPEN', 'CLOSED']),
});
export type ServiceOrder = z.infer<typeof serviceOrderSchema>;

export const SERVICE_TYPES = ['INSPECTION', 'REPLACEMENT', 'REPAIR', 'ADJUSTMENT', 'CLEANING', 'STATUS_CHANGE'] as const;
export const serviceTypeSchema = z.enum(SERVICE_TYPES);
export type ServiceType = z.infer<typeof serviceTypeSchema>;
export const SERVICE_TYPE_LABELS: Record<ServiceType, string> = {
  INSPECTION: 'Kontrola', REPLACEMENT: 'Wymiana', REPAIR: 'Naprawa', ADJUSTMENT: 'Regulacja', CLEANING: 'Czyszczenie i smarowanie', STATUS_CHANGE: 'Zmiana statusu',
};

export const replacedPartSchema = z.object({
  name: z.string().trim().min(1, 'Podaj nazwę części').max(120),
  manufacturer: z.string().trim().max(80).nullable(),
  model: z.string().trim().max(80).nullable(),
  catalogNumber: z.string().trim().max(80).nullable(),
});
export type ReplacedPart = z.infer<typeof replacedPartSchema>;

const entryFacts = {
  serviceDate: isoDate, serviceType: serviceTypeSchema,
  description: z.string().trim().min(3, 'Opisz czynność (co najmniej 3 znaki)').max(4000),
  mileage, statusAfter: componentStatusSchema, cost: money.nullable(),
  replacedParts: z.array(replacedPartSchema).max(20),
};

export const serviceHistorySchema = z.object({
  id, bicycleId: id, componentId: id, serviceOrderId: id.nullable(), ...entryFacts,
  technicianId: id, technicianName: z.string(), statusBefore: componentStatusSchema,
  documentUrl: z.string().nullable(),
  approvedAt: timestamp, createdAt: timestamp,
  /** Korekta tworzy nową wersję. Poprzednia zostaje w bazie i jest wskazana w `supersedesId`. */
  revision: z.number().int().positive(), supersedesId: id.nullable(), correctionReason: z.string().nullable(),
});
export type ServiceHistoryEntry = z.infer<typeof serviceHistorySchema>;

export const PHOTO_CATEGORIES = ['BEFORE', 'DURING', 'AFTER', 'DAMAGE', 'REPLACED_PART'] as const;
export const photoCategorySchema = z.enum(PHOTO_CATEGORIES);
export type PhotoCategory = z.infer<typeof photoCategorySchema>;
export const PHOTO_CATEGORY_LABELS: Record<PhotoCategory, string> = {
  BEFORE: 'Przed', DURING: 'W trakcie', AFTER: 'Po', DAMAGE: 'Uszkodzenie', REPLACED_PART: 'Wymieniona część',
};

export const photoSchema = z.object({
  id, bicycleId: id, componentId: id, serviceOrderId: id.nullable(), historyEntryId: id.nullable(),
  imageUrl: z.string(), thumbnailUrl: z.string(), category: photoCategorySchema,
  description: z.string(), createdAt: timestamp, authorId: id, authorName: z.string(),
});
export type ComponentPhoto = z.infer<typeof photoSchema>;

export const recommendationSchema = z.object({
  id, bicycleId: id, componentId: id, recommendation: z.string(), dueDate: isoDate.nullable(), dueMileage: mileage.nullable(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']), status: z.enum(['OPEN', 'DONE']), sourceEntryId: id.nullable(), createdAt: timestamp,
});
export type ComponentRecommendation = z.infer<typeof recommendationSchema>;

export const issueSchema = z.object({
  id, bicycleId: id, componentId: id, kind: z.enum(['WEAR', 'DAMAGE', 'NOISE', 'OTHER']), description: z.string(),
  status: z.enum(['OPEN', 'RESOLVED']), reportedById: id, reportedByName: z.string(), createdAt: timestamp, resolvedByEntryId: id.nullable(),
});
export type ComponentIssue = z.infer<typeof issueSchema>;
export const ISSUE_KIND_LABELS: Record<ComponentIssue['kind'], string> = { WEAR: 'Zużycie', DAMAGE: 'Uszkodzenie', NOISE: 'Hałas lub luz', OTHER: 'Inny problem' };

export const auditSchema = z.object({
  id, at: timestamp, actorId: id, action: z.string(), entity: z.string(), entityId: id, detail: z.string(),
});
export type AuditRecord = z.infer<typeof auditSchema>;

/* ---- Dane wejściowe zapisów ---- */

export const createEntryInput = z.object({
  bicycleId: id, componentId: id, serviceOrderId: id.nullable(),
  serviceDate: isoDate, serviceType: serviceTypeSchema.exclude(['STATUS_CHANGE']),
  description: entryFacts.description, mileage, statusAfter: z.enum(DIAGNOSIS_STATUSES), cost: money.nullable(),
  replacedParts: entryFacts.replacedParts,
  recommendation: z.string().trim().max(1000).nullable(),
  resolvedIssueIds: z.array(id).max(50),
  /** Serwisant świadomie zatwierdza wpis. Bez tego backend go odrzuci. */
  approved: z.literal(true, { message: 'Zatwierdź wpis przed zapisem' }),
}).superRefine((v, ctx) => {
  if (v.serviceType === 'REPLACEMENT' && v.replacedParts.length === 0)
    ctx.addIssue({ code: 'custom', path: ['replacedParts'], message: 'Przy wymianie podaj zamontowaną część' });
});
export type CreateEntryInput = z.infer<typeof createEntryInput>;

export const correctEntryInput = z.object({
  entryId: id, reason: z.string().trim().min(5, 'Podaj powód korekty (co najmniej 5 znaków)').max(500),
  changes: z.object({ serviceDate: isoDate, description: entryFacts.description, mileage, statusAfter: z.enum(DIAGNOSIS_STATUSES), cost: money.nullable() }).partial(),
});
export type CorrectEntryInput = z.infer<typeof correctEntryInput>;

export const updateStatusInput = z.object({
  bicycleId: id, componentId: id, status: z.enum(DIAGNOSIS_STATUSES), reason: z.string().trim().min(3, 'Podaj powód zmiany').max(500),
});
export type UpdateStatusInput = z.infer<typeof updateStatusInput>;

export const reportIssueInput = z.object({
  bicycleId: id, componentId: id, kind: issueSchema.shape.kind, description: z.string().trim().min(5, 'Opisz problem (co najmniej 5 znaków)').max(2000),
});
export type ReportIssueInput = z.infer<typeof reportIssueInput>;

export const PHOTO_MAX_BYTES = 6 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const dataUrl = z.string().regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/, 'Dozwolone są zdjęcia JPG, PNG i WebP');
export const uploadPhotoInput = z.object({
  bicycleId: id, componentId: id, serviceOrderId: id.nullable(), historyEntryId: id.nullable(),
  category: photoCategorySchema, description: z.string().trim().max(500), image: dataUrl, thumbnail: dataUrl,
});
export type UploadPhotoInput = z.infer<typeof uploadPhotoInput>;

/* ---- Widoki zwracane przez API ---- */

export const bicycleOverviewSchema = z.object({ bicycle: bicycleSchema, customerName: z.string() });
export type BicycleOverview = z.infer<typeof bicycleOverviewSchema>;

export const bicycleModelSchema = z.object({ bicycleId: id, model3DId: id.nullable(), manifestUrl: z.string().nullable(),
  /** Model wykonany dla tego roweru. Gdy jest, scena pokazuje go zamiast poglądowego. */ ownModelUrl: z.string().nullable() });
export type BicycleModel = z.infer<typeof bicycleModelSchema>;

export const componentSummarySchema = z.object({
  component: bicycleComponentSchema,
  /** Status po zebraniu statusów części wchodzących w skład zespołu. */
  effectiveStatus: componentStatusSchema,
  openIssues: z.number().int(),
});
export type ComponentSummary = z.infer<typeof componentSummarySchema>;

export const componentDetailsSchema = z.object({
  component: bicycleComponentSchema, effectiveStatus: componentStatusSchema,
  /** Części zespołu, które ten rower rzeczywiście posiada. */
  parts: z.array(componentSummarySchema),
  lastServiceDate: isoDate.nullable(), lastInspectionDate: isoDate.nullable(), lastReplacementDate: isoDate.nullable(),
  mileageAtLastEntry: mileage.nullable(), repairCount: z.number().int(), replacementCount: z.number().int(),
  nextInspection: z.object({ date: isoDate.nullable(), mileage: mileage.nullable() }).nullable(),
  issues: z.array(issueSchema),
});
export type ComponentDetails = z.infer<typeof componentDetailsSchema>;

export const historyItemSchema = serviceHistorySchema.extend({
  photos: z.array(photoSchema), order: serviceOrderSchema.nullable(),
  /** Wcześniejsze wersje wpisu, od najnowszej. */
  previousVersions: z.array(serviceHistorySchema),
});
export type HistoryItem = z.infer<typeof historyItemSchema>;

export const serviceBookSchema = z.object({
  bicycle: bicycleSchema, customerName: z.string(), components: z.array(componentSummarySchema),
  entries: z.array(historyItemSchema), recommendations: z.array(recommendationSchema), orders: z.array(serviceOrderSchema), generatedAt: timestamp,
});
export type ServiceBook = z.infer<typeof serviceBookSchema>;
