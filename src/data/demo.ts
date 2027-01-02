/**
 * Dane demonstracyjne. Wszystkie osoby, rowery i numery są zmyślone, a interfejs pokazuje
 * przy nich oznaczenie „Dane demonstracyjne". Historia powstaje przez prawdziwe reguły backendu,
 * więc statusy i zalecenia wynikają z wpisów, a nie z ręcznie ustawionych wartości.
 */
import { createAuth } from '../backend/auth';
import { createBikeService, type PhotoStorage } from '../backend/bikeService';
import { hashPassword } from '../backend/passwords';
import { DEFAULT_SETTINGS } from '../domain/shop';
import { addDays, DEFAULT_BOOKING, shopDay, slotsFor } from '../domain/workshop';
import { emptySnapshot, MemoryStore, type Snapshot } from '../backend/store';
import type { Bicycle, BicycleComponent, ReplacedPart, ServiceOrder, ServiceType, User } from '../domain/entities';
import { COMPONENT_REGISTRY, isStandardPart, modelManifestUrl, TYPICAL_PARTS } from '../domain/registry';
import type { ComponentStatus } from '../domain/status';

export const DEMO_USERS = {
  technician: { id: 'usr_tech', name: 'Marek Zieliński', role: 'technician', customerId: null },
  client: { id: 'usr_client', name: 'Anna Nowak', role: 'client', customerId: 'cus_anna' },
} satisfies Record<string, User>;
const PIOTR: User = { id: 'usr_piotr', name: 'Piotr Kowalczyk', role: 'client', customerId: 'cus_piotr' };

/** Jawne hasła istnieją tylko dla zmyślonych kont. Serwer produkcyjny nie wczytuje tych danych. */
export const DEMO_LOGINS = {
  client: { login: 'KL-100001', password: 'demo-klient-2026' },
  technician: { login: 'serwis', password: 'demo-serwis-2026' },
} as const;
const DEMO_ITERATIONS = 1000;

let bikeCount = 0;
const bike = (id: string, customerId: string, brand: string, model: string, type: Bicycle['type'], year: number, mileage: number, model3DId: string | null = type): Bicycle =>
  ({ id, customerId, number: `BK-DEMO-${String(++bikeCount).padStart(4, '0')}`, brand, model, type, year, mileage, model3DId, serialNumber: `DEMO-${id.slice(-3).toUpperCase()}`, frameNumber: null });

const BIKES: Bicycle[] = [
  bike('bic_mtb', 'cus_anna', 'Demo', 'Trail 29', 'mountain-bike', 2024, 0),
  bike('bic_city', 'cus_anna', 'Demo', 'City 7', 'city-bike', 2021, 0),
  bike('bic_ebike', 'cus_piotr', 'Demo', 'E-Trail', 'ebike', 2025, 0),
  bike('bic_road', 'cus_piotr', 'Demo', 'Road Disc', 'road-bike', 2023, 0),
  bike('bic_gravel', 'cus_piotr', 'Demo', 'Gravel 1x', 'gravel-bike', 2024, 0),
  bike('bic_nomodel', 'cus_piotr', 'Demo', 'Rower bez modelu 3D', 'city-bike', 2016, 0, null),
  bike('bic_full', 'cus_anna', 'Demo', 'Enduro 150', 'full-suspension-bike', 2025, 0),
  bike('bic_trek', 'cus_piotr', 'Demo', 'Tour 28', 'trekking-bike', 2023, 0),
];

/** Części, których dany rower nie ma. Pozostałe opcjonalne trzeba wymienić jawnie w `has`. */
const HAS: Record<string, string[]> = {
  bic_mtb: ['suspension_fork', 'front_disc', 'rear_disc', 'front_brake_hose', 'rear_brake_hose', 'rear_derailleur', 'shifter', 'shifter_controls', 'shift_cable', 'pedals'],
  bic_city: ['front_fork', 'front_brake_hose', 'rear_brake_hose', 'rear_derailleur', 'shifter', 'shifter_controls', 'shift_cable', 'pedals', 'bell', 'lights_front', 'lights_rear', 'mudguards', 'kickstand', 'luggage_rack'],
  bic_ebike: ['suspension_fork', 'front_disc', 'rear_disc', 'front_brake_hose', 'rear_brake_hose', 'rear_derailleur', 'shifter', 'shifter_controls', 'shift_cable', 'pedals', 'lights_front', 'lights_rear', 'motor', 'battery', 'motor_controller', 'display_unit', 'wiring', 'charging_port', 'torque_sensor'],
  bic_road: ['front_fork', 'front_disc', 'rear_disc', 'front_brake_hose', 'rear_brake_hose', 'rear_derailleur', 'front_derailleur', 'shifter', 'front_shifter', 'shifter_controls', 'shift_cable', 'pedals', 'display', 'bottle_cage', 'bottle'],
  bic_gravel: ['front_fork', 'front_disc', 'rear_disc', 'front_brake_hose', 'rear_brake_hose', 'rear_derailleur', 'shifter', 'shifter_controls', 'shift_cable', 'pedals', 'display', 'bottle_cage', 'lights_front', 'lights_rear'],
  bic_nomodel: ['front_fork', 'pedals'],
  bic_full: [...TYPICAL_PARTS['full-suspension-bike']],
  bic_trek: [...TYPICAL_PARTS['trekking-bike'], 'bottle'],
};

type Fit = [manufacturer: string, model: string, catalog: string | null, specs?: Record<string, string>];
const FITTED: Record<string, Record<string, Fit>> = {
  bic_mtb: {
    front_brake: ['Shimano', 'Deore M6100', null, { Typ: 'Tarczowy, hydrauliczny', Płyn: 'Olej mineralny' }],
    front_brake_pads: ['Shimano', 'B05S', null, { Mieszanka: 'Żywiczna' }], front_disc: ['Shimano', 'SM-RT64', null, { Średnica: '180 mm', Mocowanie: 'Center Lock', 'Grubość minimalna': '1,5 mm' }],
    rear_disc: ['Shimano', 'SM-RT64', null, { Średnica: '180 mm', Mocowanie: 'Center Lock', 'Grubość minimalna': '1,5 mm' }],
    chain: ['Shimano', 'CN-M6100', null, { 'Liczba biegów': '12', 'Liczba ogniw': '118' }], cassette: ['Shimano', 'CS-M6100', null, { Zakres: '10–51', 'Liczba biegów': '12' }],
    front_tire: ['Schwalbe', 'Nobby Nic', null, { Rozmiar: '29 × 2,40', System: 'Bezdętkowy' }], rear_tire: ['Schwalbe', 'Nobby Nic', null, { Rozmiar: '29 × 2,40', System: 'Bezdętkowy' }],
    main_frame: ['Demo', 'Trail 29', null, { Materiał: 'Aluminium', Rozmiar: 'L' }],
  },
};

type Step = [componentId: string, date: string, type: ServiceType, km: number, status: ComponentStatus, text: string, cost?: number | null, part?: Partial<ReplacedPart> & { name: string }, order?: string, recommendation?: string];
const HISTORY: Record<string, Step[]> = {
  bic_mtb: [
    ['front_tire', '2026-03-15', 'REPLACEMENT', 1240, 'REPLACED', 'Wymiana opony na nową, uzupełnienie mleka uszczelniającego.', 24900, { name: 'Opona 29 × 2,40', manufacturer: 'Schwalbe', model: 'Nobby Nic' }, 'ord_mtb1'],
    ['front_wheel', '2026-05-20', 'ADJUSTMENT', 1610, 'GOOD', 'Centrowanie koła. Bicie boczne poniżej 0,3 mm.', 7000, undefined, 'ord_mtb2'],
    ['chain', '2026-05-20', 'REPLACEMENT', 1610, 'REPLACED', 'Łańcuch wydłużony o 0,8%, wymieniony na nowy.', 15900, { name: 'Łańcuch 12-rzędowy', manufacturer: 'Shimano', model: 'CN-M6100' }, 'ord_mtb2'],
    ['front_hub', '2026-08-10', 'REPAIR', 2080, 'GOOD', 'Wymiana łożysk piasty. Luz usunięty.', 12000, undefined, 'ord_mtb3'],
    ['front_brake_pads', '2026-08-15', 'REPLACEMENT', 2110, 'REPLACED', 'Okładziny poniżej 0,7 mm. Założono nowe klocki i dotarto.', 13500, { name: 'Klocki hamulcowe', manufacturer: 'Shimano', model: 'B05S' }, 'ord_mtb3'],
    ['front_brake', '2026-10-20', 'INSPECTION', 2460, 'GOOD', 'Kontrola układu hamulcowego. Skok dźwigni prawidłowy.', 0, undefined, 'ord_mtb4'],
    ['suspension_fork', '2026-10-20', 'REPAIR', 2460, 'GOOD', 'Serwis dolnych goleni: nowe uszczelki i olej.', 22000, undefined, 'ord_mtb4'],
    ['main_frame', '2026-10-20', 'INSPECTION', 2460, 'GOOD', 'Spawy i łączenia bez pęknięć.', 0, undefined, 'ord_mtb4'],
    ['bottom_bracket', '2026-12-12', 'INSPECTION', 2790, 'GOOD', 'Brak luzu, łożyska pracują cicho.', 0, undefined, 'ord_mtb5'],
    ['front_brake_caliper', '2026-12-12', 'ADJUSTMENT', 2790, 'ATTENTION', 'Regulacja zacisku. Jeden tłoczek wraca wolniej.', 4000, undefined, 'ord_mtb5', 'Sprawdź tłoczek zacisku po około 100 km. Jeśli nadal wraca wolno, potrzebne będzie czyszczenie zacisku.'],
    ['cassette', '2026-12-12', 'INSPECTION', 2790, 'WORN', 'Trzy środkowe koronki wyraźnie zużyte. Łańcuch przeskakuje pod obciążeniem.', 0, undefined, 'ord_mtb5'],
    ['rear_derailleur', '2026-12-12', 'INSPECTION', 2790, 'REPAIR', 'Wózek wygięty po uderzeniu, hak do prostowania.', 0, undefined, 'ord_mtb5'],
    ['front_wheel', '2026-12-15', 'INSPECTION', 2810, 'GOOD', 'Kontrola luzów. Bez uwag.', 0, undefined, 'ord_mtb5'],
  ],
  bic_city: [
    ['chain', '2026-04-08', 'CLEANING', 3900, 'GOOD', 'Czyszczenie i smarowanie napędu.', 4000, undefined, 'ord_city1'],
    ['rear_tire', '2026-04-08', 'INSPECTION', 3900, 'ATTENTION', 'Drobne pęknięcia na boku opony.', 0, undefined, 'ord_city1'],
    ['lights_rear', '2026-09-02', 'REPLACEMENT', 4420, 'REPLACED', 'Stara lampa nie świeciła. Zamontowano nową.', 6900, { name: 'Lampa tylna na bagażnik' }, 'ord_city2'],
    ['rear_brake_pads', '2026-09-02', 'INSPECTION', 4420, 'WORN', 'Okładziny starte do znacznika.', 0, undefined, 'ord_city2'],
  ],
  bic_ebike: [
    ['motor', '2026-06-11', 'INSPECTION', 980, 'GOOD', 'Diagnostyka bez kodów błędów.', 9000, undefined, 'ord_eb1'],
    ['battery', '2026-06-11', 'INSPECTION', 980, 'GOOD', 'Pojemność mierzona zgodna z normą.', 0, undefined, 'ord_eb1'],
    ['chain', '2026-11-05', 'INSPECTION', 1870, 'WORN', 'Wydłużenie 0,75%. Zalecana wymiana.', 0, undefined, 'ord_eb2'],
    ['torque_sensor', '2026-11-05', 'ADJUSTMENT', 1870, 'GOOD', 'Kalibracja czujnika.', 5000, undefined, 'ord_eb2'],
  ],
  bic_road: [
    ['front_brake', '2026-07-19', 'REPAIR', 5200, 'GOOD', 'Odpowietrzenie układu.', 9000, undefined, 'ord_rd1'],
    ['rear_tire', '2026-07-19', 'REPLACEMENT', 5200, 'REPLACED', 'Wymiana po przecięciu bieżnika.', 21900, { name: 'Opona 700 × 28C' }, 'ord_rd1'],
    ['headset', '2026-10-03', 'INSPECTION', 6350, 'ATTENTION', 'Lekki luz, skasowany. Do ponownej kontroli.', 0, undefined, 'ord_rd2'],
  ],
  bic_gravel: [['rear_wheel', '2026-09-14', 'ADJUSTMENT', 1450, 'GOOD', 'Centrowanie i wyrównanie naciągu szprych.', 7000, undefined, 'ord_gr1']],
  bic_full: [
    ['rear_shock', '2026-06-20', 'REPAIR', 640, 'GOOD', 'Serwis komory powietrznej: nowe uszczelki i smar.', 18000, undefined, 'ord_fs1'],
    ['swingarm', '2026-06-20', 'INSPECTION', 640, 'GOOD', 'Spawy i okolice osi bez pęknięć.', 0, undefined, 'ord_fs1'],
    ['suspension_bearings', '2026-11-18', 'INSPECTION', 1580, 'WORN', 'Łożyska głównego obrotu chroboczą, wyczuwalny luz boczny.', 0, undefined, 'ord_fs2', 'Wymień komplet łożysk zawieszenia przed sezonem.'],
    ['shock_mounts', '2026-11-18', 'ADJUSTMENT', 1580, 'ATTENTION', 'Dokręcono dolną śrubę dampera. Tuleja ma lekki luz.', 3000, undefined, 'ord_fs2'],
  ],
  bic_trek: [
    ['chain', '2026-05-28', 'CLEANING', 6100, 'GOOD', 'Czyszczenie i smarowanie napędu.', 4000, undefined, 'ord_tr1'],
    ['rear_brake_pads', '2026-05-28', 'REPLACEMENT', 6100, 'REPLACED', 'Okładziny starte do blaszki. Założono nowe.', 9500, { name: 'Klocki hamulcowe' }, 'ord_tr1'],
    ['luggage_rack', '2026-05-28', 'INSPECTION', 6100, 'ATTENTION', 'Jedna śruba mocująca była poluzowana, dokręcona.', 0, undefined, 'ord_tr1'],
  ],
  bic_nomodel: [['chain', '2026-05-06', 'INSPECTION', 8100, 'ATTENTION', 'Wydłużenie 0,5%.', 0, undefined, 'ord_nm1']],
};

const ORDERS: [string, string, string, string, 'OPEN' | 'CLOSED'][] = [
  ['ord_mtb1', 'bic_mtb', 'Wymiana opony', '2026-03-15', 'CLOSED'], ['ord_mtb2', 'bic_mtb', 'Przegląd wiosenny', '2026-05-20', 'CLOSED'], ['ord_mtb3', 'bic_mtb', 'Piasta i hamulce', '2026-08-10', 'CLOSED'],
  ['ord_mtb4', 'bic_mtb', 'Przegląd jesienny', '2026-10-20', 'CLOSED'], ['ord_mtb5', 'bic_mtb', 'Diagnostyka po uderzeniu', '2026-12-12', 'OPEN'],
  ['ord_city1', 'bic_city', 'Przegląd podstawowy', '2026-04-08', 'CLOSED'], ['ord_city2', 'bic_city', 'Oświetlenie i hamulce', '2026-09-02', 'OPEN'],
  ['ord_eb1', 'bic_ebike', 'Przegląd gwarancyjny', '2026-06-11', 'CLOSED'], ['ord_eb2', 'bic_ebike', 'Przegląd napędu', '2026-11-05', 'OPEN'],
  ['ord_rd1', 'bic_road', 'Hamulce i opona', '2026-07-19', 'CLOSED'], ['ord_rd2', 'bic_road', 'Kontrola sterów', '2026-10-03', 'CLOSED'],
  ['ord_gr1', 'bic_gravel', 'Centrowanie koła', '2026-09-14', 'CLOSED'], ['ord_nm1', 'bic_nomodel', 'Kontrola napędu', '2026-05-06', 'CLOSED'],
  ['ord_fs1', 'bic_full', 'Serwis dampera', '2026-06-20', 'CLOSED'], ['ord_fs2', 'bic_full', 'Kontrola zawieszenia', '2026-11-18', 'OPEN'], ['ord_tr1', 'bic_trek', 'Przegląd przed sezonem', '2026-05-28', 'CLOSED'],
];

export interface DemoPhoto { componentId: string; bicycleId: string; date: string; category: 'BEFORE' | 'DURING' | 'AFTER' | 'DAMAGE' | 'REPLACED_PART'; description: string; url: string; thumb: string }

/** Kalendarz układa się wokół podanego dnia, żeby w wersji demonstracyjnej zawsze coś się działo. */
export async function buildDemoSnapshot(photos: DemoPhoto[] = [], today = new Date()): Promise<Snapshot> {
  const snap = emptySnapshot();
  snap.users = [...Object.values(DEMO_USERS), PIOTR];
  const changedAt = '2026-01-05T09:00:00.000Z';
  snap.credentials = await Promise.all(([[DEMO_USERS.client, null, DEMO_LOGINS.client.password], [PIOTR, null, DEMO_LOGINS.client.password], [DEMO_USERS.technician, DEMO_LOGINS.technician.login, DEMO_LOGINS.technician.password]] as const)
    .map(async ([u, login, password]) => ({ id: u.id, login, passwordHash: await hashPassword(password, DEMO_ITERATIONS), changedAt })));
  // Dane firmy, marki i zasady karty są prawdziwe. Zmyślone są osoby, rowery i wpisy.
  snap.settings = [{ id: 'shop', data: DEFAULT_SETTINGS }];
  snap.customers = [{ id: 'cus_anna', number: 'KL-100001', name: 'Anna Nowak', phone: null, email: null }, { id: 'cus_piotr', number: 'KL-100002', name: 'Piotr Kowalczyk', phone: null, email: null }];
  snap.bicycles = structuredClone(BIKES);
  snap.orders = ORDERS.map(([id, bicycleId, title, openedAt, status], i): ServiceOrder => ({ id, bicycleId, number: `DEMO/${String(i + 1).padStart(3, '0')}`, title, openedAt, status }));
  for (const b of BIKES) {
    const has = new Set(HAS[b.id]);
    // Rower miejski ma hamulce szczękowe, więc jego zespół hamulca nie zawiera tarczy.
    snap.components.push(...COMPONENT_REGISTRY.filter((r) => isStandardPart(r, b.type) || has.has(r.componentId)).map((r): BicycleComponent => {
      const f = FITTED[b.id]?.[r.componentId];
      return { id: `${b.id}__${r.componentId}`, bicycleId: b.id, componentRegistryId: r.componentId, manufacturer: f?.[0] ?? null, model: f?.[1] ?? null, catalogNumber: f?.[2] ?? null, serialNumber: null, installationDate: null, mileageAtInstallation: null, status: 'UNKNOWN', specifications: f?.[3] ?? {} };
    }));
  }

  addPast(snap, shopDay(today));

  const store = new MemoryStore(snap);
  let clock = today;
  let n = 0;
  const service = createBikeService({ store, now: () => clock, newId: () => `demo_${++n}`, passwordIterations: DEMO_ITERATIONS, resolveManifestUrl: () => null });
  for (const [bicycleId, steps] of Object.entries(HISTORY))
    for (const [componentId, serviceDate, serviceType, mileage, statusAfter, description, cost = null, part, serviceOrderId = null, recommendation = null] of steps) {
      clock = new Date(`${serviceDate}T12:${String(n % 60).padStart(2, '0')}:00Z`);
      await service.createComponentServiceEntry(DEMO_USERS.technician, {
        bicycleId, componentId, serviceOrderId, serviceDate, serviceType, description, mileage, statusAfter, cost, recommendation, resolvedIssueIds: [], approved: true,
        replacedParts: part ? [{ manufacturer: null, model: null, catalogNumber: null, ...part }] : [],
      });
    }
  clock = new Date('2026-12-20T17:20:00Z');
  await service.reportIssue(DEMO_USERS.client, { bicycleId: 'bic_mtb', componentId: 'chain', kind: 'NOISE', description: 'Napęd głośno pracuje na dwóch największych koronkach.' });

  await addCustomerService(service, (iso) => { clock = new Date(iso); });
  await addWorkshop(service, shopDay(today), (iso) => { clock = new Date(iso); });

  const out = store.snapshot();
  for (const x of out.notifications) if (x.createdAt < '2026-12-15') x.readAt = x.createdAt;
  out.photos = photos.map((p, i) => {
    const entry = out.history.find((h) => h.bicycleId === p.bicycleId && h.componentId === p.componentId && h.serviceDate === p.date);
    return { id: `demo_photo_${i + 1}`, bicycleId: p.bicycleId, componentId: p.componentId, serviceOrderId: entry?.serviceOrderId ?? null, historyEntryId: entry?.id ?? null, imageUrl: p.url, thumbnailUrl: p.thumb, category: p.category, description: p.description, createdAt: `${p.date}T13:0${i % 10}:00.000Z`, authorId: DEMO_USERS.technician.id, authorName: DEMO_USERS.technician.name };
  });
  return out;
}

/** Dzień dodania roweru. Klient ma konto od pierwszego roweru. */
const ADDED: Record<string, string> = { bic_mtb: '2026-03-14', bic_city: '2026-04-07', bic_nomodel: '2026-05-05', bic_trek: '2026-05-27', bic_ebike: '2026-06-10', bic_full: '2026-06-19', bic_road: '2026-07-18', bic_gravel: '2026-09-12' };
/** Zakończone zlecenia dostają zapis w kalendarzu i wydaną kartę, a klienci wejścia do aplikacji. Dzięki temu „Pulpit" ma co liczyć. */
function addPast(snap: Snapshot, today: string) {
  const tech = DEMO_USERS.technician;
  snap.audit.push(...Object.entries(ADDED).map(([id, day]) => ({ id: `demo_added_${id}`, at: `${day}T08:00:00.000Z`, actorId: tech.id, action: 'bicycle.create', entity: 'bicycles', entityId: id, detail: 'Dane demonstracyjne' })));
  const closed = snap.orders.filter((o) => o.status === 'CLOSED' && addDays(o.openedAt, 4) < addDays(today, -30));
  for (const [i, o] of closed.entries()) {
    const service = ['Mały serwis', 'Duży serwis', 'Mały serwis', 'Serwis amortyzatora'][i % 4]!, booked = i % 3 !== 2, ready = addDays(o.openedAt, 1 + (i % 4));
    if (booked) snap.appointments.push({ id: `demo_past_visit_${i}`, bicycleId: o.bicycleId, guest: null, service, note: '', day: o.openedAt, hour: '09:00', status: 'ARRIVED', reason: null, createdById: i % 2 ? tech.id : snap.bicycles.find((b) => b.id === o.bicycleId)!.customerId === 'cus_anna' ? DEMO_USERS.client.id : PIOTR.id, createdAt: `${addDays(o.openedAt, -3)}T10:00:00.000Z`, steps: null, estimateId: null, staffNote: null });
    snap.serviceCards.push({ id: `demo_past_card_${i}`, bicycleId: o.bicycleId, number: o.number, appointmentId: booked ? `demo_past_visit_${i}` : null, serviceOrderId: o.id, status: 'RELEASED', receivedOn: o.openedAt, promisedOn: ready, mileage: 0, request: o.title, accessories: '', note: '', tasks: [], technicianId: tech.id, technicianName: tech.name, createdAt: `${o.openedAt}T08:00:00.000Z`, readyAt: `${ready}T14:00:00.000Z`, releasedAt: `${ready}T15:00:00.000Z` });
  }
  for (let i = 0, day = '2026-08-03'; day < today && i < 400; i++, day = addDays(day, 1 + (i % 3)))
    snap.visits.push({ id: `demo_visit_${i}`, userId: i % 3 ? DEMO_USERS.client.id : PIOTR.id, at: `${day}T17:00:00.000Z` });
}

type Service = ReturnType<typeof createBikeService>;
/** Gwarancje, kosztorysy i pieczątki przechodzą przez te same reguły co w pracy serwisu. */
async function addCustomerService(s: Service, at: (iso: string) => void) {
  const { technician: tech, client } = DEMO_USERS;
  const warranty = async (bicycleId: string, startsAt: string, endsAt: string, inspections: [string, string, number | null][], done: [string, number, string][]) => {
    at(`${startsAt}T10:00:00Z`);
    const w = await s.addWarranty(tech, { bicycleId, title: 'Gwarancja na rower', provider: 'Demo', startsAt, endsAt, terms: 'Warunkiem są przeglądy w terminie. Gwarancja nie obejmuje części zużywalnych.', inspections: inspections.map(([name, dueDate, dueMileage]) => ({ name, dueDate, dueMileage })) });
    for (const [i, [doneAt, doneMileage, note]] of done.entries()) { at(`${doneAt}T15:00:00Z`); await s.completeInspection(tech, { id: w.inspections[i]!.id, doneAt, doneMileage, note }); }
  };
  await warranty('bic_mtb', '2025-03-10', '2027-03-10', [['Przegląd zerowy', '2025-04-10', 300], ['Przegląd po pierwszym roku', '2026-03-10', 1500], ['Przegląd przed końcem gwarancji', '2027-01-15', 4000]],
    [['2025-04-08', 140, 'Dokręcono śruby i wyregulowano przerzutkę.'], ['2026-03-06', 1230, 'Bez uwag. Wyczyszczono i nasmarowano napęd.']]);
  await warranty('bic_ebike', '2025-06-01', '2027-06-01', [['Przegląd zerowy', '2025-07-01', 300], ['Przegląd roczny', '2026-06-15', 2000], ['Przegląd przed końcem gwarancji', '2027-05-15', 5000]],
    [['2025-06-28', 210, 'Aktualizacja oprogramowania silnika.'], ['2026-06-11', 980, 'Diagnostyka bez kodów błędów.']]);

  const line = (kind: 'PART' | 'LABOUR', componentId: string | null, name: string, unitPrice: number, reason = '', quantity = 1) => ({ kind, componentId, name, unitPrice, reason, quantity });
  at('2026-09-02T09:00:00Z');
  const lamp = await s.saveEstimate(tech, { id: null, bicycleId: 'bic_city', diagnosis: 'Tylna lampa nie świeci, przewód cały. Do wymiany.', validUntil: null, items: [line('PART', 'lights_rear', 'Lampa tylna na bagażnik', 6900, 'Uszkodzona elektronika lampy.'), line('LABOUR', 'lights_rear', 'Montaż lampy', 2000)] });
  const sentLamp = await s.sendEstimate(tech, { id: lamp.id });
  at('2026-09-02T11:30:00Z');
  await s.decideEstimate(client, { id: lamp.id, revision: sentLamp.revision, accept: true, note: '' });
  at('2026-09-02T16:00:00Z');
  await s.completeEstimate(tech, { id: lamp.id });
  // Ten rower pokazuje w demo opłacony paszport, pozostałe ofertę.
  await s.changePassportOrder(tech, { bicycleId: 'bic_city', action: 'PAY' });

  at('2026-11-06T09:00:00Z');
  const eb = await s.saveEstimate(tech, { id: null, bicycleId: 'bic_ebike', diagnosis: 'Łańcuch wydłużony o 0,75%, kaseta jeszcze w normie.', validUntil: null, items: [line('PART', 'chain', 'Łańcuch do e-bike', 18900, 'Przekroczona granica zużycia.'), line('LABOUR', 'chain', 'Wymiana łańcucha i regulacja', 6000)] });
  const sentEb = await s.sendEstimate(tech, { id: eb.id });
  await s.decideEstimate(PIOTR, { id: eb.id, revision: sentEb.revision, accept: true, note: 'Proszę o telefon przed odbiorem.' });

  at('2026-12-16T10:15:00Z');
  const mtb = await s.saveEstimate(tech, {
    id: null, bicycleId: 'bic_mtb', diagnosis: 'Wózek tylnej przerzutki jest wygięty po uderzeniu. Kaseta ma zużyte środkowe koronki, przez co łańcuch przeskakuje pod obciążeniem.', validUntil: null,
    items: [line('PART', 'rear_derailleur', 'Tylna przerzutka 12-rzędowa', 32900, 'Wygięty wózek, nie da się go bezpiecznie wyprostować.'), line('PART', 'cassette', 'Kaseta 10–51', 34900, 'Trzy środkowe koronki są zużyte.'), line('LABOUR', 'rear_derailleur', 'Prostowanie haka, montaż i regulacja napędu', 15000)],
  });
  await s.sendEstimate(tech, { id: mtb.id });
  at('2026-12-16T10:20:00Z');
  for (const note of ['Serwis dolnych goleni', 'Wymiana łożysk piasty', 'Duży serwis roweru miejskiego']) await s.changeLoyalty(tech, { bicycleId: 'bic_mtb', action: 'STAMP', note });
}

/** Wizyty na najbliższe dni otwarcia i trzy rowery, które już stoją w serwisie. */
async function addWorkshop(s: Service, today: string, at: (iso: string) => void) {
  const tech = DEMO_USERS.technician;
  const open = Array.from({ length: 30 }, (_, i) => addDays(today, i + 1)).filter((d) => slotsFor(DEFAULT_BOOKING, d).length);
  const receive = async (daysAgo: number, bicycleId: string, facts: { request: string; accessories: string; note: string; promisedOn: string | null }, extra: string[]) => {
    at(`${addDays(today, -daysAgo)}T06:30:00Z`);
    const { hints, mileage } = await s.getIntake(tech, bicycleId);
    return s.receiveBicycle(tech, { bicycleId, appointmentId: null, mileage, ...facts, tasks: [...hints.map(({ text, componentId }) => ({ id: null, text, componentId })), ...extra.map((text) => ({ id: null, text, componentId: null }))] });
  };
  const eb = await receive(3, 'bic_ebike', { request: 'Napęd głośno pracuje pod górę.', accessories: 'Ładowarka, kluczyk do akumulatora', note: 'Zadzwonić przed odbiorem.', promisedOn: open[0]! }, ['Jazda próbna']);
  await s.setCardTask(tech, { cardId: eb.id, taskId: eb.tasks[0]!.id, done: true });
  const full = await receive(2, 'bic_full', { request: 'Stuka tylne zawieszenie.', accessories: '', note: 'Komplet łożysk zamówiony.', promisedOn: open[2]! }, []);
  await s.setCardStatus(tech, { id: full.id, status: 'WAITING' });
  const old = await receive(4, 'bic_nomodel', { request: 'Przegląd przed zimą.', accessories: 'Zapięcie', note: '', promisedOn: today }, ['Nasmarować napęd', 'Dopompować koła']);
  for (const t of old.tasks) await s.setCardTask(tech, { cardId: old.id, taskId: t.id, done: true });
  await s.setCardStatus(tech, { id: old.id, status: 'READY' });
  at(`${addDays(today, -1)}T10:00:00Z`);
  const visit = (user: User, bicycleId: string, day: string, hour: string, service: string, note = '') => s.saveAppointment(user, { id: null, bicycleId, day, hour, service, note });
  await visit(tech, 'bic_road', open[0]!, slotsFor(DEFAULT_BOOKING, open[0]!)[1]!, 'Duży serwis', 'Sprawdzić luz sterów.');
  await visit(tech, 'bic_trek', open[1]!, slotsFor(DEFAULT_BOOKING, open[1]!)[0]!, 'Mały serwis');
  const guest = await s.saveAppointment(tech, { id: null, bicycleId: null, guest: { name: 'Pan Marek', phone: '600 000 009', bike: 'Kross Level, czerwony' }, day: open[0]!, hour: slotsFor(DEFAULT_BOOKING, open[0]!)[4]!, service: 'Mały serwis', note: 'Dzwonił w sprawie hamulców.' });
  await s.saveVisitPlan(tech, { id: guest.id, steps: [{ id: null, text: 'Zalanie i odpowietrzenie hamulców hydraulicznych', price: 8000 }, { id: null, text: 'Sprawdzić klocki', price: null }], staffNote: 'Przedni hamulec łapie powietrze. Sprawdzić przewód przy klamce.', estimate: false });
  await s.saveDayMark(tech, { kind: 'LEAVE', employee: 'rafal', fromDay: open[1]!, toDay: open[3]!, note: '' });
  await s.saveDayMark(tech, { kind: 'LEAVE', employee: 'rafik', fromDay: open[6]!, toDay: open[8]!, note: 'Wyjazd' });
  await visit(PIOTR, 'bic_gravel', open[1]!, slotsFor(DEFAULT_BOOKING, open[1]!)[3]!, 'Mały serwis', 'Tylne koło znów bije.');
}

/** Kompletna aplikacja w pamięci przeglądarki: reguły, logowanie i dane demonstracyjne. */
export async function createDemoApp(base: string, photos: DemoPhoto[], photoStorage?: PhotoStorage) {
  const store = new MemoryStore(await buildDemoSnapshot(photos));
  return {
    service: createBikeService({ store, photos: photoStorage, passwordIterations: DEMO_ITERATIONS, resolveManifestUrl: modelManifestUrl(base) }),
    auth: createAuth({ store, iterations: DEMO_ITERATIONS }),
  };
}
