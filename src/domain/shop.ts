/** Obsługa klienta: kosztorysy, gwarancje, karta lojalnościowa, powiadomienia, paszport i ustawienia serwisu. */
import { z } from 'zod';
import { bicycleSchema, bicycleTypeSchema, customerSchema, id, isoDate, mileage, money, phone, replacedPartSchema, serviceTypeSchema, timestamp } from './entities';
import { componentStatusSchema } from './status';
import { bookingRulesSchema, CARD_STATUSES, DEFAULT_BOOKING, ESTIMATE_STATUSES, type VisitStep } from './workshop';

const text = (max: number, min = 1, message = 'Uzupełnij to pole') => z.string().trim().min(min, message).max(max);
const optional = (max: number) => z.string().trim().max(max).nullable();

/* ---- Kosztorys ---- */

export type EstimateStatus = (typeof ESTIMATE_STATUSES)[number];
export const ESTIMATE_STATUS_LABELS: Record<EstimateStatus, string> = {
  DRAFT: 'Szkic', SENT: 'Czeka na decyzję', ACCEPTED: 'Zaakceptowany', REJECTED: 'Odrzucony', COMPLETED: 'Naprawa zakończona',
};
export const estimateItemSchema = z.object({
  /** Część z rejestru roweru albo null, gdy pozycja nie dotyczy jednej części. */
  componentId: id.nullable(), kind: z.enum(['PART', 'LABOUR']),
  name: text(160, 2, 'Podaj nazwę pozycji'),
  reason: z.string().trim().max(1000),
  quantity: z.number().int('Podaj liczbę całkowitą').min(1, 'Co najmniej 1').max(99),
  unitPrice: money,
});
export type EstimateItem = z.infer<typeof estimateItemSchema>;
export const estimateSchema = z.object({
  id, bicycleId: id, number: z.string(), status: z.enum(ESTIMATE_STATUSES),
  diagnosis: z.string(), items: z.array(estimateItemSchema), validUntil: isoDate.nullable(),
  /** Rośnie przy każdej wysyłce. Klient akceptuje dokładnie tę wersję, którą widział. */
  revision: z.number().int().min(0),
  serviceOrderId: id.nullable(), technicianId: id, technicianName: z.string(),
  createdAt: timestamp, sentAt: timestamp.nullable(), decidedAt: timestamp.nullable(), decisionNote: z.string().nullable(), completedAt: timestamp.nullable(),
});
export type Estimate = z.infer<typeof estimateSchema>;
export const estimateTotal = (e: Pick<Estimate, 'items'>) => e.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);

/** Pozycje kosztorysu z kroków wizyty. */
export const stepItems = (steps: readonly Pick<VisitStep, 'text' | 'price'>[]) => steps.flatMap((s): EstimateItem[] => (s.price === null ? [] : [{ componentId: null, kind: 'LABOUR', name: s.text, reason: '', quantity: 1, unitPrice: s.price }]));

export const saveEstimateInput = z.object({
  id: id.nullable(), bicycleId: id, diagnosis: text(4000, 5, 'Opisz wynik oględzin (co najmniej 5 znaków)'),
  items: z.array(estimateItemSchema).min(1, 'Dodaj co najmniej jedną pozycję').max(60), validUntil: isoDate.nullable(),
});
export type SaveEstimateInput = z.infer<typeof saveEstimateInput>;
export const estimateRefInput = z.object({ id });
export const decideEstimateInput = z.object({ id, revision: z.number().int(), accept: z.boolean(), note: z.string().trim().max(1000) });
export type DecideEstimateInput = z.infer<typeof decideEstimateInput>;

/* ---- Gwarancja ---- */

export const warrantySchema = z.object({
  id, bicycleId: id, title: z.string(), provider: z.string().nullable(), startsAt: isoDate, endsAt: isoDate, terms: z.string().nullable(), createdAt: timestamp,
});
export type Warranty = z.infer<typeof warrantySchema>;
export const inspectionSchema = z.object({
  id, warrantyId: id, bicycleId: id, name: z.string(), dueDate: isoDate, dueMileage: mileage.nullable(),
  doneAt: isoDate.nullable(), doneMileage: mileage.nullable(), note: z.string().nullable(), technicianName: z.string().nullable(),
});
export type WarrantyInspection = z.infer<typeof inspectionSchema>;
export const warrantyViewSchema = warrantySchema.extend({ inspections: z.array(inspectionSchema) });
export type WarrantyView = z.infer<typeof warrantyViewSchema>;

export const INSPECTION_STATES = { DONE: 'Wykonany', OVERDUE: 'Po terminie', SOON: 'Zbliża się termin', PLANNED: 'Zaplanowany' } as const;
export type InspectionState = keyof typeof INSPECTION_STATES;
/** Przypomnienie zaczyna się 30 dni przed terminem. */
export const REMINDER_DAYS = 30;
export function inspectionState(i: Pick<WarrantyInspection, 'doneAt' | 'dueDate' | 'dueMileage'>, today: string, km: number): InspectionState {
  if (i.doneAt) return 'DONE';
  if (i.dueDate < today || (i.dueMileage !== null && km > i.dueMileage)) return 'OVERDUE';
  const soon = new Date(Date.parse(`${today}T00:00:00Z`) + REMINDER_DAYS * 86_400_000).toISOString().slice(0, 10);
  return i.dueDate <= soon ? 'SOON' : 'PLANNED';
}

export const addWarrantyInput = z.object({
  bicycleId: id, title: text(120), provider: optional(120), startsAt: isoDate, endsAt: isoDate, terms: optional(2000),
  inspections: z.array(z.object({ name: text(120), dueDate: isoDate, dueMileage: mileage.nullable() })).max(20),
}).superRefine((v, ctx) => {
  if (v.endsAt <= v.startsAt) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Koniec gwarancji musi być po jej początku' });
  v.inspections.forEach((i, n) => { if (i.dueDate < v.startsAt || i.dueDate > v.endsAt) ctx.addIssue({ code: 'custom', path: ['inspections', n, 'dueDate'], message: 'Termin musi mieścić się w okresie gwarancji' }); });
});
export type AddWarrantyInput = z.infer<typeof addWarrantyInput>;
export const completeInspectionInput = z.object({ id, doneAt: isoDate, doneMileage: mileage, note: text(1000, 3, 'Opisz wynik przeglądu (co najmniej 3 znaki)') });
export type CompleteInspectionInput = z.infer<typeof completeInspectionInput>;

/* ---- Karta lojalnościowa ---- */

export const loyaltyRulesSchema = z.object({
  enabled: z.boolean(), stampsRequired: z.number().int().min(2, 'Co najmniej 2').max(50, 'Najwyżej 50'),
  reward: z.string().trim().max(200),
  /** Pieczątka należy się, gdy robocizna albo części przekroczą próg w groszach. Null wyłącza dany warunek. */
  labourOver: money.nullable(), partsOver: money.nullable(),
});
export type LoyaltyRules = z.infer<typeof loyaltyRulesSchema>;
/** Jedna naprawa daje najwyżej jedną pieczątkę, także gdy spełnia oba warunki. */
export function earnsStamp(rules: LoyaltyRules, e: Pick<Estimate, 'items'>): boolean {
  const sum = (kind: EstimateItem['kind']) => estimateTotal({ items: e.items.filter((i) => i.kind === kind) });
  return rules.enabled && ((rules.labourOver !== null && sum('LABOUR') > rules.labourOver) || (rules.partsOver !== null && sum('PART') > rules.partsOver));
}
/** Ruch na karcie: +1 za usługę albo ujemna liczba przy odbiorze nagrody. Saldo to suma ruchów. */
export const loyaltyEventSchema = z.object({ id, customerId: id, points: z.number().int(), note: z.string(), sourceId: id.nullable(), createdAt: timestamp });
export type LoyaltyEvent = z.infer<typeof loyaltyEventSchema>;
export const loyaltyCardSchema = z.object({ customerName: z.string(), rules: loyaltyRulesSchema, balance: z.number().int(), events: z.array(loyaltyEventSchema) });
export type LoyaltyCard = z.infer<typeof loyaltyCardSchema>;
export const loyaltyInput = z.object({ bicycleId: id, action: z.enum(['STAMP', 'REDEEM']), note: z.string().trim().max(200) });
export type LoyaltyInput = z.infer<typeof loyaltyInput>;

/* ---- Powiadomienia ---- */

export const notificationSchema = z.object({
  id, /** Klient, do którego trafia powiadomienie. Null oznacza serwis. */ customerId: id.nullable(),
  bicycleId: id.nullable(), view: z.enum(['bike', 'estimates', 'passport', 'loyalty', 'calendar']),
  title: z.string(), body: z.string(), createdAt: timestamp, readAt: timestamp.nullable(),
});
export type Notification = z.infer<typeof notificationSchema>;
export const messageInput = z.object({ bicycleId: id, title: text(120), body: text(2000, 3, 'Napisz wiadomość (co najmniej 3 znaki)') });
export type MessageInput = z.infer<typeof messageInput>;

/* ---- SMS i e-mail ---- */

export const CHANNELS = ['SMS', 'EMAIL'] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABELS: Record<Channel, string> = { SMS: 'SMS', EMAIL: 'E-mail' };
/** Kanały, do których serwer ma podłączonego dostawcę. */
export const channelsSchema = z.object({ SMS: z.boolean(), EMAIL: z.boolean() });
export type Channels = z.infer<typeof channelsSchema>;
export const deliverySchema = z.object({
  id, notificationId: id, customerId: id, channel: z.enum(CHANNELS), recipient: z.string(),
  status: z.enum(['PENDING', 'SENDING', 'SENT', 'FAILED']), attempts: z.number().int(), error: z.string().nullable(), createdAt: timestamp, updatedAt: timestamp,
});
export type Delivery = z.infer<typeof deliverySchema>;
export const DELIVERY_LABELS: Record<Delivery['status'], string> = { PENDING: 'Czeka na wysyłkę', SENDING: 'W trakcie wysyłki', SENT: 'Przekazany do dostawcy', FAILED: 'Niewysłany' };
export const deliveryViewSchema = deliverySchema.extend({ title: z.string() });
export type DeliveryView = z.infer<typeof deliveryViewSchema>;

const email = z.string().trim().pipe(z.email('Sprawdź adres e-mail').max(200)).nullable();
export const saveCustomerInput = z.object({ id, name: text(120, 2, 'Podaj imię i nazwisko klienta'), phone, email });
export type SaveCustomerInput = z.input<typeof saveCustomerInput>;

/* ---- Paszport: bez danych klienta, serwisanta, kosztów i numeru do logowania ---- */

export const passportSchema = z.object({
  bicycle: bicycleSchema.omit({ id: true, customerId: true, number: true, model3DId: true }),
  components: z.array(z.object({ componentId: id, status: componentStatusSchema, manufacturer: z.string().nullable(), model: z.string().nullable(), installationDate: isoDate.nullable() })),
  entries: z.array(z.object({ date: isoDate, componentId: id, serviceType: serviceTypeSchema, description: z.string(), mileage, statusAfter: componentStatusSchema, replacedParts: z.array(replacedPartSchema) })),
  recommendations: z.array(z.object({ componentId: id, recommendation: z.string(), dueDate: isoDate.nullable() })),
  warranties: z.array(z.object({
    title: z.string(), provider: z.string().nullable(), startsAt: isoDate, endsAt: isoDate, terms: z.string().nullable(),
    inspections: z.array(inspectionSchema.pick({ name: true, dueDate: true, dueMileage: true, doneAt: true, doneMileage: true, note: true })),
  })),
  shopName: z.string(), generatedAt: timestamp,
});
export type Passport = z.infer<typeof passportSchema>;

/** Płatny dokument PDF: paszport i kosztorysy zlecone przez klienta, z cenami. */
export const passportDocumentSchema = passportSchema.extend({
  estimates: z.array(estimateSchema.pick({ number: true, diagnosis: true, items: true, completedAt: true }).extend({ acceptedOn: isoDate })),
});
export type PassportDocument = z.infer<typeof passportDocumentSchema>;

/** Jeden rower ma najwyżej jedno zamówienie, dlatego `id` to identyfikator roweru. Po opłaceniu dokument można pobierać bez limitu. */
export const passportOrderSchema = z.object({
  id, bicycleId: id, status: z.enum(['REQUESTED', 'PAID', 'CANCELLED']), /** Cena w groszach z chwili zamówienia. */ price: money,
  requestedAt: timestamp.nullable(), paidAt: timestamp.nullable(),
});
export type PassportOrder = z.infer<typeof passportOrderSchema>;
export const passportViewSchema = passportSchema.extend({ /** Kwota do zapłaty za dokument. */ price: money, order: passportOrderSchema.nullable() });
export type PassportView = z.infer<typeof passportViewSchema>;
/** Klient zamawia i wycofuje. Wpłatę potwierdza tylko serwis. */
export const passportOrderInput = z.object({ bicycleId: id, action: z.enum(['REQUEST', 'PAY', 'CANCEL']) });
export type PassportOrderInput = z.infer<typeof passportOrderInput>;

/* ---- Twój rower w 3D ---- */

/** Płatny model konkretnego roweru. Powstaje poza aplikacją, a serwis wgrywa gotowy plik GLB. Zasady zamówienia są takie jak w paszporcie. */
export const modelOrderSchema = passportOrderSchema.extend({ /** Adres pliku modelu. Ma go tylko opłacone zamówienie. */ modelUrl: z.string().nullable() });
export type ModelOrder = z.infer<typeof modelOrderSchema>;
/** Przeglądarka dowiaduje się tylko, czy model jest gotowy. Adres pliku dostaje wyłącznie scena 3D. */
export const modelOrderViewSchema = passportOrderSchema.extend({ ready: z.boolean() });
export type ModelOrderView = z.infer<typeof modelOrderViewSchema>;
export const modelOfferSchema = z.object({ price: money, order: modelOrderViewSchema.nullable() });
export type ModelOffer = z.infer<typeof modelOfferSchema>;
export const MODEL_MAX_BYTES = 8 * 1024 * 1024;
export const MODEL_DATA_PREFIX = 'data:model/gltf-binary;base64,';
export const uploadModelInput = z.object({ bicycleId: id, file: z.string().regex(/^data:model\/gltf-binary;base64,[A-Za-z0-9+/]+=*$/, 'Wybierz plik modelu .glb') });
export type UploadModelInput = z.infer<typeof uploadModelInput>;

/* ---- Części, rowery i dostęp ---- */

export const saveComponentInput = z.object({
  bicycleId: id, componentId: id, manufacturer: optional(80), model: optional(80), catalogNumber: optional(80), serialNumber: optional(80),
  installationDate: isoDate.nullable(), mileageAtInstallation: mileage.nullable(),
  specifications: z.record(z.string().trim().min(1).max(60), z.string().trim().max(200)).refine((r) => Object.keys(r).length <= 30, 'Za dużo pól'),
});
export type SaveComponentInput = z.infer<typeof saveComponentInput>;

const bikeFacts = {
  brand: text(80, 1, 'Podaj markę'), model: text(80, 1, 'Podaj model'), type: bicycleTypeSchema,
  year: z.number().int().min(1950, 'Sprawdź rok').max(2100, 'Sprawdź rok').nullable(), serialNumber: optional(80), frameNumber: optional(80), mileage,
};
export const updateBicycleInput = z.object({ id, ...bikeFacts });
export type UpdateBicycleInput = z.infer<typeof updateBicycleInput>;
export const createBicycleInput = z.object({
  /** Istniejący klient albo null, gdy tworzymy nowego. */
  customerId: id.nullable(), customerName: z.string().trim().max(120), customerPhone: phone, customerEmail: email,
  ...bikeFacts,
  optionalParts: z.array(id).max(60),
}).superRefine((v, ctx) => { if (!v.customerId && v.customerName.length < 2) ctx.addIssue({ code: 'custom', path: ['customerName'], message: 'Podaj imię i nazwisko klienta' }); });
export type CreateBicycleInput = z.input<typeof createBicycleInput>;
export const customerRowSchema = z.object({ id, number: z.string(), name: z.string(), phone: z.string().nullable(), email: z.string().nullable(), bikes: z.array(z.object({ id, label: z.string(), number: z.string() })) });
export type CustomerRow = z.infer<typeof customerRowSchema>;
/** Rower na karcie klienta: dane do edycji i to, co wymaga reakcji serwisu. */
export const customerBikeSchema = bicycleSchema.extend({
  openIssues: z.number().int(), partsToCheck: z.number().int(), openEstimates: z.number().int(), lastServiceOn: isoDate.nullable(),
  nextVisit: z.object({ day: isoDate, hour: z.string() }).nullable(), activeCard: z.object({ number: z.string(), status: z.enum(CARD_STATUSES) }).nullable(),
  /** Rodzaj można poprawić tylko przed pierwszym wpisem, bo zależy od niego lista części. */
  typeEditable: z.boolean(),
});
export type CustomerBike = z.infer<typeof customerBikeSchema>;
export const customerDetailsSchema = customerSchema.extend({ bikes: z.array(customerBikeSchema) });
export type CustomerDetails = z.infer<typeof customerDetailsSchema>;
/** Hasło wraca tylko raz, zaraz po wygenerowaniu. W bazie zostaje wyłącznie jego skrót. */
export const accessSchema = z.object({ bicycleId: id, customerNumber: z.string(), password: z.string().nullable(), customerName: z.string() });
export type Access = z.infer<typeof accessSchema>;

/* ---- Ustawienia serwisu ---- */

export const shopInfoSchema = z.object({
  name: z.string().trim().max(120), about: z.string().trim().max(600),
  phone: z.string().trim().max(40), email: z.union([z.literal(''), z.email('Sprawdź adres e-mail')]), address: z.string().trim().max(200), hours: z.string().trim().max(200),
  website: z.union([z.literal(''), z.url({ protocol: /^https?$/, message: 'Podaj pełny adres, na przykład https://…' })]),
  /** Marki, których serwis jest dealerem. */
  brands: z.array(text(60)).max(40),
  /** Systemy e-bike, dla których serwis jest centrum serwisowym. */
  ebikeSystems: z.array(text(60)).max(40),
  /** Cena w groszach. Null oznacza wycenę po oględzinach. */
  services: z.array(z.object({ name: text(80), description: z.string().trim().max(300), price: money.nullable().default(null), priceTo: money.nullable().default(null) })
    .refine((s) => s.priceTo === null || (s.price !== null && s.priceTo > s.price), { path: ['price'], message: 'Druga kwota musi być wyższa' })).max(30),
});
export type ShopInfo = z.infer<typeof shopInfoSchema>;
/** Cennik dla serwisanta. Cena w groszach. */
export const priceListSchema = z.array(z.object({ name: text(160, 2, 'Podaj nazwę usługi'), price: money, /** Górna granica widełek. */ priceTo: money.nullable() }).refine((s) => s.priceTo === null || s.priceTo > s.price, { path: ['price'], message: 'Druga kwota musi być wyższa' })).max(200);
export type PriceItem = z.infer<typeof priceListSchema>[number];
/** Cennik podany przez właściciela, w złotych. Druga kwota to górna granica widełek. */
const PRICES: readonly (readonly [string, number, number?])[] = [
  ['Serwis amortyzatora powietrznego – olejowego (FOX, Rock Shox, DT Swiss)', 300],
  ['Serwis dampera, komora powietrzna (FOX, Rock Shox, inne)', 250],
  ['Serwis amortyzatora sprężynowego', 150],
  ['Ustawienie amortyzatora powietrznego', 20],
  ['Serwis napędu i aktualizacja systemu Bosch', 150],
  ['Serwis sztyc regulowanych – dropperów (Reverb, Kindshock, inne)', 190],
  ['Przycięcie rury sterowej widelca, aluminium lub stal', 50],
  ['Przycięcie rury sterowej, carbon', 60],
  ['Przycięcie kierownicy, carbon', 80],
  ['Przycięcie kierownicy, aluminium', 40],
  ['Osadzenie gwiazdki steru', 30],
  ['Regulacja przerzutek', 50],
  ['Montaż lub demontaż łożysk suportu mechanizmu korbowego', 40],
  ['Wymiana dętki lub opony', 30, 50],
  ['Wymiana linki hamulca lub przerzutki', 30, 80],
  ['Prostowanie lub wymiana haka przerzutki', 50],
  ['Złożenie koła', 90],
  ['Złożenie koła karbonowego', 150],
  ['Centrowanie koła', 80, 150],
  ['Montaż opony w systemie Tubeless', 50],
  ['Naklejanie szytek', 100],
  ['Montaż lub demontaż łożyska maszynowego z piast kół oraz zawieszenia', 20],
  ['Wymiana klocków hamulcowych', 30, 40],
  ['Wymiana przewodu hamulcowego wewnątrz ramy z odpowietrzeniem hamulca', 130],
  ['Wymiana linki przerzutki wewnątrz ramy', 80, 100],
  ['Zalanie i odpowietrzenie hamulców hydraulicznych', 80],
  ['Mycie roweru i czyszczenie napędu', 100],
  ['Montaż owijki na kierownicy', 60],
  ['Zakucie łańcucha', 30],
  ['Pompowanie kół', 5],
  ['Roboczogodzina', 150],
  ['Woskowanie łańcucha na gorąco', 100],
];
/** Cena cyfrowego paszportu roweru podana przez właściciela: 89 zł. */
const PASSPORT_PRICE = 8900;
/** Cena modelu „Twój rower w 3D” podana przez właściciela: 49 zł. */
const MODEL_PRICE = 4900;
export const shopSettingsSchema = z.object({
  info: shopInfoSchema, prices: priceListSchema, loyalty: loyaltyRulesSchema, booking: bookingRulesSchema,
  passportPrice: money.min(100, 'Podaj co najmniej 1 zł').default(PASSPORT_PRICE),
  modelPrice: money.min(100, 'Podaj co najmniej 1 zł').default(MODEL_PRICE),
});
export type ShopSettings = z.infer<typeof shopSettingsSchema>;
/** Ustawienia początkowe. Marki i systemy podał właściciel, a kontakt i pakiety pochodzą ze strony alchimowiczbike.pl/serwis. Zmienia je panel „Serwis”. */
export const DEFAULT_SETTINGS: ShopSettings = {
  info: {
    name: 'Alchimowicz BIKE', about: 'Sklep i serwis rowerowy w Jeleniej Górze. Serwisujemy rowery wszystkich marek, także elektryczne.',
    phone: '+48 534 303 153', email: 'sklep@alchimowiczbike.pl', address: 'Moniuszki 1B, 58-506 Jelenia Góra', hours: 'Pon-Pt 9:00-18:00, Sob 10:00-13:00',
    website: 'https://alchimowiczbike.pl/serwis/',
    brands: ['KTM', 'Raymon', 'Cannondale', 'Storm'], ebikeSystems: ['Bosch', 'Avinox', 'Panasonic', 'Yamaha'],
    // Stałą cenę mają tylko mały i duży serwis. Resztę serwisant wycenia ręcznie przy zapisie.
    services: [
      { name: 'Serwis rowerów wszystkich marek', description: 'Od regulacji po wymianę części, z kosztorysem do Twojej akceptacji.', price: null, priceTo: null },
      { name: 'Mały serwis', description: 'Mycie roweru, czyszczenie napędu, regulacja przerzutek i hamulców.', price: 20000, priceTo: null },
      { name: 'Duży serwis', description: 'Zakres małego serwisu oraz czyszczenie i smarowanie łożysk, kół, suportu i bieżni sterowych.', price: 30000, priceTo: null },
      { name: 'Serwis e-bike', description: 'Obsługa napędów Bosch, Avinox, Panasonic i Yamaha.', price: null, priceTo: null },
      { name: 'Serwis amortyzatorów i damperów', description: 'Amortyzatory powietrzne, olejowe i sprężynowe, dampery oraz sztyce regulowane.', price: null, priceTo: null },
      { name: 'Bikefitting', description: 'Ustaw rower do siebie.', price: null, priceTo: null },
      { name: 'Złożenie roweru', description: 'Składamy rower pod zamówienie.', price: null, priceTo: null },
    ],
  },
  prices: PRICES.map(([name, from, to]) => ({ name, price: from * 100, priceTo: to === undefined ? null : to * 100 })),
  // Zasady podane przez właściciela: robocizna powyżej 250 zł albo części powyżej 500 zł, a za 8 pieczątek rabat 200 zł.
  loyalty: { enabled: true, stampsRequired: 8, reward: 'Rabat 200 zł', labourOver: 25000, partsOver: 50000 },
  booking: DEFAULT_BOOKING,
  passportPrice: PASSPORT_PRICE,
  modelPrice: MODEL_PRICE,
};

/** Wszystko, co można wybrać jako usługę: najpierw pakiety, potem cennik. */
export interface Choice { name: string; price: number | null; priceTo: number | null }
export const catalogue = (s: ShopSettings): { packages: Choice[]; prices: Choice[] } => ({ packages: s.info.services.map((x) => ({ name: x.name, price: x.price ?? null, priceTo: x.priceTo ?? null })), prices: s.prices });
export const findChoice = (s: ShopSettings, name: string): Choice | undefined => { const c = catalogue(s); return [...c.packages, ...c.prices].find((x) => x.name === name); };

/* ---- Logowanie ---- */

export const loginInput = z.object({ login: z.string().trim().min(1, 'Podaj numer klienta').max(80), password: z.string().min(1, 'Podaj hasło').max(200) });
export const changePasswordInput = z.object({ current: z.string().min(1, 'Podaj obecne hasło').max(200), next: z.string().min(10, 'Hasło musi mieć co najmniej 10 znaków').max(200) });
export type ChangePasswordInput = z.infer<typeof changePasswordInput>;

/** Konto pracownika serwisu. Hasło wraca tylko raz, zaraz po wygenerowaniu. */
export const staffInput = z.object({ /** Istniejące konto, któremu ustawiamy nowe hasło, albo null dla nowego. */ id: id.nullable(), name: text(120, 2, 'Podaj imię i nazwisko'), login: z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9._-]{2,40}$/, 'Małe litery i cyfry, co najmniej 3 znaki, pierwsza litera') });
export type StaffInput = z.input<typeof staffInput>;
export const staffSchema = z.object({ id, name: z.string(), login: z.string() });
export type Staff = z.infer<typeof staffSchema>;
export const staffAccessSchema = staffSchema.extend({ password: z.string() });
export type StaffAccess = z.infer<typeof staffAccessSchema>;

export interface Credential { id: string; login: string | null; passwordHash: string; changedAt: string }
export interface SessionRow { id: string; userId: string; expiresAt: string }
export interface LoginAttempt { id: string; failures: number; lastAt: string }
export interface SettingsRow { id: string; data: ShopSettings }
