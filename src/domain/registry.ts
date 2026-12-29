import { z } from 'zod';
import type { BicycleType } from './entities';

/**
 * Centralny rejestr komponentów. To jedyne miejsce, które łączy identyfikator części
 * z nazwą, kategorią, nazwami mesh i regułami serwisowymi. Kod 3D i dane serwisowe
 * odwołują się wyłącznie do `componentId`, nigdy do nazwy mesh.
 */
export const GROUPS = {
  frame: 'Rama',
  suspension: 'Tylne zawieszenie',
  front: 'Przód roweru',
  rear: 'Tył roweru',
  drivetrain: 'Napęd',
  cockpit: 'Kierownica',
  saddle: 'Siodło',
  accessories: 'Wyposażenie',
  ebike: 'E-bike',
} as const;
export type ComponentGroup = keyof typeof GROUPS;

export const CATEGORIES = {
  frame: 'Rama', suspension: 'Zawieszenie', wheels: 'Koła', brakes: 'Hamulce', drivetrain: 'Napęd',
  cockpit: 'Kokpit', seating: 'Siodło', accessories: 'Wyposażenie', electric: 'Układ elektryczny',
} as const;
export type ComponentCategory = keyof typeof CATEGORIES;

const vec3 = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3 = z.infer<typeof vec3>;

export const registryEntrySchema = z.object({
  componentId: z.string().regex(/^[a-z][a-z0-9_]*$/),
  displayName: z.string().min(1),
  groups: z.array(z.enum(Object.keys(GROUPS) as [ComponentGroup, ...ComponentGroup[]])).min(1),
  category: z.enum(Object.keys(CATEGORIES) as [ComponentCategory, ...ComponentCategory[]]),
  /** Dozwolone nazwy mesh lub węzłów w plikach GLB. Manifest modelu może je nadpisać. */
  meshNames: z.array(z.string()),
  /** Zespół logiczny: lista części, z których się składa. */
  children: z.array(z.string()).optional(),
  serviceable: z.boolean(),
  trackHistory: z.boolean(),
  optional: z.boolean(),
  /** Kierunek, z którego najlepiej widać część (układ modelu: +X przód, +Y góra, +Z strona napędu). */
  viewDirection: vec3,
  /** Przesunięcie w widoku rozłożonym, w metrach. */
  explode: vec3,
  /** Zalecany odstęp między kontrolami. */
  serviceInterval: z.object({ months: z.number().int().positive(), km: z.number().int().positive().nullable() }).nullable(),
  care: z.string(),
  specFields: z.array(z.string()),
});
export type RegistryEntry = z.infer<typeof registryEntrySchema>;

type Row = Partial<Omit<RegistryEntry, 'componentId' | 'displayName' | 'groups' | 'category'>> & { mesh?: string[] };

const R: Vec3 = [0.35, 0.22, 1];
const L: Vec3 = [0.35, 0.22, -1];
const FR: Vec3 = [1, 0.35, 0.75];
const FL: Vec3 = [1, 0.3, -0.75];
const RR: Vec3 = [-0.8, 0.25, 1];
const RL: Vec3 = [-0.8, 0.3, -1];
const RIDER: Vec3 = [-0.75, 0.75, 0.55];

const every = (months: number, km: number | null = null) => ({ months, km });
const camel = (id: string) => id.split('_').map((p) => p[0]!.toUpperCase() + p.slice(1)).join('');

function part(id: string, displayName: string, groups: ComponentGroup[], category: ComponentCategory, row: Row = {}): RegistryEntry {
  const { mesh = [], ...rest } = row;
  return registryEntrySchema.parse({
    componentId: id, displayName, groups, category,
    meshNames: rest.children ? [] : [id, camel(id), ...mesh],
    serviceable: true, trackHistory: true, optional: true,
    viewDirection: R, explode: [0, 0, 0], serviceInterval: null, care: '', specFields: [],
    ...rest,
  });
}

const FRAME: Row = { optional: false, serviceInterval: every(12, 5000), care: 'Myj letnią wodą bez myjki ciśnieniowej. Po każdym upadku obejrzyj spawy i okolice łączeń rur.', specFields: ['Materiał', 'Rozmiar'] };
const WHEEL_F: Vec3 = [0.55, 0, 0];
const WHEEL_R: Vec3 = [-0.5, 0, 0];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

const BRAKE_CARE = {
  disc: 'Nie dotykaj tarczy palcami. Czyść ją alkoholem izopropylowym. Wymień, gdy ma mniej niż podaje producent (zwykle 1,5 mm).',
  caliper: 'Sprawdź, czy tłoczki wracają równo i czy nie ma śladów oleju.',
  pads: 'Wymień, gdy okładzina ma mniej niż 1 mm. Nowe klocki trzeba dotrzeć około 20 mocnymi hamowaniami.',
  lever: 'Dźwignia nie powinna dochodzić do kierownicy. Miękki skok oznacza powietrze w układzie.',
  hose: 'Szukaj przetarć i załamań, zwłaszcza przy główce ramy.',
};

function wheelSide(side: 'front' | 'rear'): RegistryEntry[] {
  const f = side === 'front';
  const adj = f ? 'Przedni' : 'Tylny';
  const adjN = f ? 'Przednie' : 'Tylne';
  const adjF = f ? 'Przednia' : 'Tylna';
  const g: ComponentGroup[] = [side];
  const base = f ? WHEEL_F : WHEEL_R;
  const right = f ? FR : RR;
  const left = f ? FL : RL;
  const Side = f ? 'Front' : 'Rear';
  return [
    part(`${side}_wheel`, `${adjN} koło`, g, 'wheels', { children: ['tire', 'rim', 'spokes', 'hub'].map((p) => `${side}_${p}`), optional: false, viewDirection: right, serviceInterval: every(12, 3000), care: 'Zakręć kołem i sprawdź, czy nie bije na boki.', specFields: ['Rozmiar', 'Oś'] }),
    part(`${side}_rim`, `${adjF} obręcz`, g, 'wheels', { optional: false, viewDirection: right, explode: base, serviceInterval: every(12, 5000), care: 'Szukaj wgnieceń i pęknięć przy otworach nypli.', specFields: ['Średnica', 'Szerokość wewnętrzna'], mesh: [`Rim_${Side}`] }),
    part(`${side}_spokes`, `${adjN} szprychy`, g, 'wheels', { optional: false, viewDirection: right, explode: base, serviceInterval: every(12, 3000), care: 'Szprychy powinny dźwięczeć podobnie po obu stronach koła.', specFields: ['Liczba', 'Zaplot'], mesh: [`Spokes_${Side}`] }),
    part(`${side}_hub`, `${adjF} piasta`, g, 'wheels', { optional: false, viewDirection: left, explode: add(base, [0, 0, -0.2]), serviceInterval: every(12, 5000), care: 'Sprawdź luz, chwytając koło przy obręczy i poruszając nim na boki.', specFields: ['Oś', 'Liczba otworów', 'Łożyska'], mesh: [`Hub_${Side}`] }),
    part(`${side}_tire`, `${adjF} opona`, g, 'wheels', { optional: false, viewDirection: right, explode: base, serviceInterval: every(6, 2500), care: 'Sprawdzaj ciśnienie przed jazdą. Wymień oponę, gdy widać oplot lub pęknięcia boków.', specFields: ['Rozmiar', 'Ciśnienie', 'System'], mesh: [`Tire_${Side}`, `Tyre_${Side}`] }),
    part(`${side}_brake`, `${adj} układ hamulcowy`, g, 'brakes', { children: [`${side}_disc`, `${side}_brake_caliper`, `${side}_brake_pads`, `${side}_brake_lever`, `${side}_brake_hose`], optional: false, viewDirection: left, serviceInterval: every(12, 2000), care: 'Przed jazdą naciśnij obie dźwignie i sprawdź, czy hamulec łapie pewnie.', specFields: ['Typ', 'Płyn'] }),
    part(`${side}_disc`, `${adjF} tarcza hamulcowa`, g, 'brakes', { viewDirection: left, explode: add(base, [0, 0, -0.34]), serviceInterval: every(12, 4000), care: BRAKE_CARE.disc, specFields: ['Średnica', 'Mocowanie', 'Grubość minimalna'], mesh: [`Rotor_${Side}`] }),
    // Przedni zacisk i klocki widać od strony ramy. Z przodu zasłania je goleń widelca.
    part(`${side}_brake_caliper`, `${adj} zacisk hamulca`, g, 'brakes', { optional: false, viewDirection: f ? [-0.9, 0.3, -0.9] : left, explode: add(base, f ? [0.1, 0.1, -0.46] : [0.02, 0.16, -0.46]), serviceInterval: every(12, 4000), care: BRAKE_CARE.caliper, specFields: ['Tłoczki', 'Mocowanie'], mesh: [`Caliper_${Side}`] }),
    part(`${side}_brake_pads`, `${adjN} klocki hamulcowe`, g, 'brakes', { optional: false, viewDirection: f ? [-1, 0.2, -0.3] : left, explode: add(base, f ? [0.1, 0.22, -0.46] : [0.02, 0.28, -0.46]), serviceInterval: every(6, 1500), care: BRAKE_CARE.pads, specFields: ['Mieszanka', 'Kształt'], mesh: [`BrakePads_${Side}`] }),
    part(`${side}_brake_lever`, `${adjF} dźwignia hamulca`, [side, 'cockpit'], 'brakes', { optional: false, viewDirection: f ? [0.6, 0.6, -0.8] : [0.6, 0.6, 0.8], explode: [0.22, 0.24, f ? -0.12 : 0.12], serviceInterval: every(12, 4000), care: BRAKE_CARE.lever, specFields: ['Strona', 'Regulacja'], mesh: [`Lever_${Side}`] }),
    part(`${side}_brake_hose`, `${adj} przewód hamulcowy`, g, 'brakes', { viewDirection: f ? FL : L, explode: f ? [0.3, 0.12, -0.2] : [0, 0.05, -0.3], serviceInterval: every(24, null), care: BRAKE_CARE.hose, specFields: ['Typ'], mesh: [`Hose_${Side}`] }),
  ];
}

export const COMPONENT_REGISTRY: readonly RegistryEntry[] = [
  part('main_frame', 'Rama', ['frame'], 'frame', { ...FRAME, children: ['top_tube', 'down_tube', 'seat_tube', 'head_tube', 'chain_stays', 'seat_stays'], specFields: ['Materiał', 'Rozmiar', 'Kolor'] }),
  part('top_tube', 'Rura górna', ['frame'], 'frame', FRAME),
  part('down_tube', 'Rura dolna', ['frame'], 'frame', FRAME),
  part('seat_tube', 'Rura podsiodłowa', ['frame'], 'frame', FRAME),
  part('head_tube', 'Główka ramy', ['frame'], 'frame', { ...FRAME, viewDirection: FR }),
  part('rear_triangle', 'Tylny trójkąt', ['frame'], 'frame', { ...FRAME, children: ['chain_stays', 'seat_stays'], viewDirection: RR }),
  part('chain_stays', 'Dolne widełki', ['frame'], 'frame', { ...FRAME, viewDirection: RL }),
  part('seat_stays', 'Górne widełki', ['frame'], 'frame', { ...FRAME, viewDirection: RL }),
  part('rear_suspension', 'Tylne zawieszenie', ['suspension'], 'suspension', { children: ['rear_shock', 'shock_mounts', 'swingarm', 'rocker_link', 'suspension_bearings'], viewDirection: R, serviceInterval: every(12, 2500), care: 'Unieś rower za siodło i sprawdź, czy tył nie stuka. Stuk oznacza luz w łożyskach lub mocowaniu dampera.', specFields: ['Skok', 'Typ zawieszenia'] }),
  part('rear_shock', 'Damper', ['suspension'], 'suspension', { viewDirection: [0.25, 0.15, 1], explode: [0.08, 0.02, 0.4], serviceInterval: every(6, 1500), care: 'Po jeździe przetrzyj tłok miękką szmatką. Ciśnienie sprawdzaj pompką do amortyzatorów, bo zwykła nie ma odpowiedniego zakresu.', specFields: ['Długość i skok', 'Ciśnienie', 'SAG'], mesh: ['Damper', 'Shock'] }),
  part('shock_mounts', 'Mocowanie dampera', ['suspension'], 'suspension', { viewDirection: [0.25, 0.15, 1], explode: [0.08, 0.02, 0.56], serviceInterval: every(12, 2500), care: 'Śruby dokręcaj momentem podanym przez producenta ramy. Zużyte tuleje powodują stuki.', specFields: ['Wymiar tulei', 'Moment dokręcenia'] }),
  part('swingarm', 'Wahacz', ['suspension', 'rear'], 'suspension', { viewDirection: RL, explode: [-0.2, 0.03, 0], serviceInterval: every(12, 5000), care: 'Obejrzyj spawy i okolice osi. Wahacz nie powinien ruszać się na boki.', specFields: ['Materiał', 'Oś'] }),
  part('rocker_link', 'Łącznik zawieszenia', ['suspension'], 'suspension', { viewDirection: [-0.1, 0.25, -1], explode: [-0.02, 0.14, -0.3], serviceInterval: every(12, 2500), care: 'Sprawdź dokręcenie śrub i szukaj pęknięć przy otworach.', specFields: ['Materiał'] }),
  part('suspension_bearings', 'Łożyska zawieszenia', ['suspension'], 'suspension', { viewDirection: [-0.1, 0.2, -1], explode: [-0.02, 0.03, -0.42], serviceInterval: every(12, 2500), care: 'Nie kieruj na nie myjki ciśnieniowej. Opór lub chrobotanie przy ruchu wahacza oznacza wymianę.', specFields: ['Rozmiar', 'Liczba'] }),
  part('headset', 'Stery', ['frame', 'cockpit'], 'cockpit', { optional: false, viewDirection: FR, explode: [0.12, 0.13, 0], serviceInterval: every(12, 5000), care: 'Zaciśnij przedni hamulec i porusz rowerem w przód i w tył. Stukanie oznacza luz.', specFields: ['Standard'] }),
  part('bottom_bracket', 'Suport', ['frame', 'drivetrain'], 'drivetrain', { optional: false, explode: [0, -0.16, 0.16], serviceInterval: every(12, 5000), care: 'Chwyć ramiona korby i porusz nimi na boki. Nie powinno być luzu ani chrobotania.', specFields: ['Standard', 'Szerokość mufy'] }),

  part('front_fork', 'Widelec sztywny', ['front'], 'frame', { viewDirection: FR, explode: [0.26, -0.03, 0], serviceInterval: every(12, 5000), care: 'Po uderzeniu w koło sprawdź golenie i koronę.', specFields: ['Materiał', 'Oś'] }),
  part('suspension_fork', 'Widelec amortyzowany', ['front'], 'suspension', { viewDirection: FR, explode: [0.26, -0.03, 0], serviceInterval: every(6, 1500), care: 'Po każdej jeździe przetrzyj golenie. Serwis dolnych goleni wykonuj co około 50 godzin jazdy.', specFields: ['Skok', 'Oś', 'Ciśnienie'] }),
  ...wheelSide('front'),
  ...wheelSide('rear'),

  part('chain', 'Łańcuch', ['drivetrain'], 'drivetrain', { optional: false, explode: [0, -0.02, 0.5], serviceInterval: every(3, 800), care: 'Czyść i smaruj co 150 do 200 km. Wymień przy wydłużeniu 0,5 do 0,75%.', specFields: ['Liczba biegów', 'Liczba ogniw'] }),
  part('crankset', 'Mechanizm korbowy', ['drivetrain'], 'drivetrain', { children: ['crank_arm_right', 'crank_arm_left', 'chainring'], optional: false, serviceInterval: every(12, 5000), care: 'Sprawdź moment dokręcenia śrub ramion.', specFields: ['Długość ramion', 'Zębatki'] }),
  part('crank_arm_right', 'Prawe ramię korby', ['drivetrain'], 'drivetrain', { optional: false, explode: [0, -0.06, 0.66], serviceInterval: every(12, 5000), care: 'Skrzypienie pod obciążeniem to najczęściej poluzowana śruba.', specFields: ['Długość'] }),
  part('crank_arm_left', 'Lewe ramię korby', ['drivetrain'], 'drivetrain', { optional: false, viewDirection: L, explode: [0, -0.06, -0.32], serviceInterval: every(12, 5000), care: 'Skrzypienie pod obciążeniem to najczęściej poluzowana śruba.', specFields: ['Długość'] }),
  part('chainring', 'Zębatka przednia', ['drivetrain'], 'drivetrain', { optional: false, explode: [0, -0.04, 0.36], serviceInterval: every(12, 4000), care: 'Zęby w kształcie płetwy rekina oznaczają zużycie.', specFields: ['Liczba zębów'] }),
  part('cassette', 'Kaseta', ['drivetrain', 'rear'], 'drivetrain', { optional: false, viewDirection: RR, explode: [-0.5, 0, 0.3], serviceInterval: every(12, 3000), care: 'Czyść szczotką między koronkami. Zwykle wystarcza na dwa lub trzy łańcuchy.', specFields: ['Zakres', 'Liczba biegów'] }),
  part('rear_derailleur', 'Tylna przerzutka', ['drivetrain', 'rear'], 'drivetrain', { viewDirection: RR, explode: [-0.34, -0.12, 0.42], serviceInterval: every(12, 3000), care: 'Po uderzeniu sprawdź, czy hak przerzutki nie jest krzywy.', specFields: ['Liczba biegów', 'Wózek'] }),
  part('front_derailleur', 'Przednia przerzutka', ['drivetrain'], 'drivetrain', { explode: [0.04, 0.14, 0.4], serviceInterval: every(12, 3000), care: 'Łańcuch nie powinien ocierać o prowadnicę na skrajnych biegach.', specFields: ['Mocowanie'] }),
  part('shifter', 'Manetka tylnej przerzutki', ['drivetrain', 'cockpit'], 'drivetrain', { viewDirection: [0.6, 0.6, 0.9], explode: [0.1, 0.3, 0.16], serviceInterval: every(12, 4000), care: 'Ciężka praca manetki to zwykle zabrudzona linka lub pancerz.', specFields: ['Liczba biegów'] }),
  part('front_shifter', 'Manetka przedniej przerzutki', ['drivetrain', 'cockpit'], 'drivetrain', { viewDirection: [0.6, 0.6, -0.9], explode: [0.1, 0.3, -0.16], serviceInterval: every(12, 4000), care: 'Ciężka praca manetki to zwykle zabrudzona linka lub pancerz.', specFields: ['Liczba biegów'] }),
  part('shift_cable', 'Linka i pancerz przerzutki', ['drivetrain'], 'drivetrain', { explode: [0.08, 0.1, 0.24], serviceInterval: every(12, 4000), care: 'Wymień, gdy zmiana biegów zaczyna się opóźniać.', specFields: ['Typ'] }),
  part('pedals', 'Pedały', ['drivetrain'], 'drivetrain', { explode: [0, -0.2, 0], serviceInterval: every(12, 5000), care: 'Lewy pedał ma lewy gwint. Raz w roku nasmaruj gwinty.', specFields: ['Typ'] }),

  part('handlebar', 'Kierownica', ['cockpit'], 'cockpit', { optional: false, viewDirection: RIDER, explode: [0.12, 0.3, 0], serviceInterval: every(12, 5000), care: 'Po upadku obejrzyj okolice mostka. Kierownicę karbonową dokręcaj wyłącznie kluczem dynamometrycznym.', specFields: ['Szerokość', 'Średnica', 'Materiał'] }),
  part('grips', 'Chwyty lub owijka', ['cockpit'], 'cockpit', { optional: false, viewDirection: RIDER, explode: [0.02, 0.38, 0], serviceInterval: every(12, null), care: 'Chwyt nie może się obracać na kierownicy.', specFields: ['Typ'], mesh: ['bar_tape', 'BarTape'] }),
  part('stem', 'Mostek', ['cockpit'], 'cockpit', { optional: false, viewDirection: FR, explode: [0.14, 0.21, 0], serviceInterval: every(12, 5000), care: 'Śruby dokręcaj na krzyż, momentem podanym na mostku.', specFields: ['Długość', 'Kąt'] }),
  part('brake_levers', 'Dźwignie hamulca', ['cockpit'], 'brakes', { children: ['front_brake_lever', 'rear_brake_lever'], optional: false, viewDirection: FR, care: BRAKE_CARE.lever, serviceInterval: every(12, 4000) }),
  part('shifter_controls', 'Manetki przerzutek', ['cockpit'], 'drivetrain', { children: ['shifter', 'front_shifter'], viewDirection: FR, care: 'Zmieniaj biegi przy lekkim nacisku na pedały.', serviceInterval: every(12, 4000) }),
  part('display', 'Licznik rowerowy', ['cockpit'], 'accessories', { viewDirection: RIDER, explode: [0.24, 0.4, 0], serviceInterval: every(24, null), care: 'Aktualizuj oprogramowanie i ładuj przed dłuższą trasą.', specFields: ['Zasilanie'] }),
  part('bell', 'Dzwonek', ['cockpit', 'accessories'], 'accessories', { viewDirection: RIDER, explode: [0.12, 0.44, -0.1], serviceInterval: every(24, null), care: 'Dzwonek jest obowiązkowym wyposażeniem roweru.' }),

  part('saddle', 'Siodło', ['saddle'], 'seating', { optional: false, viewDirection: [0.5, 0.55, 1], explode: [-0.06, 0.36, 0], serviceInterval: every(12, null), care: 'Sprawdź, czy pręty nie są wygięte, a siodło nie skrzypi.', specFields: ['Szerokość'] }),
  part('seatpost', 'Sztyca', ['saddle'], 'seating', { optional: false, explode: [-0.04, 0.22, 0], serviceInterval: every(6, null), care: 'Raz na pół roku wyjmij, oczyść i nasmaruj. Nie przekraczaj znacznika minimalnego osadzenia.', specFields: ['Średnica', 'Długość'] }),
  part('seatpost_clamp', 'Obejma sztycy', ['saddle'], 'seating', { optional: false, explode: [-0.02, 0.1, 0], serviceInterval: every(12, null), care: 'Dokręcaj momentem podanym na obejmie.', specFields: ['Średnica'] }),

  part('lights_front', 'Oświetlenie przednie', ['accessories'], 'accessories', { viewDirection: FR, explode: [0.36, 0.28, 0], serviceInterval: every(12, null), care: 'Ustaw światło tak, aby nie oślepiało innych.', specFields: ['Zasilanie', 'Moc'] }),
  part('lights_rear', 'Oświetlenie tylne', ['accessories'], 'accessories', { viewDirection: [-1, 0.25, 0.5], explode: [-0.24, 0.2, 0], serviceInterval: every(12, null), care: 'Przetrzyj klosz po jeździe w deszczu.', specFields: ['Zasilanie'] }),
  part('bottle_cage', 'Koszyk na bidon', ['accessories'], 'accessories', { explode: [0.02, 0.04, 0.2], serviceInterval: every(24, null), care: 'Sprawdź dokręcenie śrub w ramie.' }),
  part('bottle', 'Bidon', ['accessories'], 'accessories', { serviceable: false, trackHistory: false, explode: [0.06, 0.1, 0.36], care: 'Myj po każdym użyciu.' }),
  part('mudguards', 'Błotniki', ['accessories'], 'accessories', { viewDirection: [-0.5, 0.35, 1], explode: [0, 0.2, 0], serviceInterval: every(12, null), care: 'Błotnik nie może ocierać o oponę.' }),
  part('kickstand', 'Nóżka', ['accessories'], 'accessories', { viewDirection: RL, explode: [-0.06, -0.14, -0.2], serviceInterval: every(24, null), care: 'Sprawdź dokręcenie i nasmaruj przegub.' }),
  part('luggage_rack', 'Bagażnik', ['accessories'], 'accessories', { viewDirection: [-0.7, 0.55, 1], explode: [-0.3, 0.32, 0], serviceInterval: every(12, null), care: 'Nie przekraczaj dopuszczalnego obciążenia.', specFields: ['Nośność'] }),
  part('accessories', 'Akcesoria dodatkowe', ['accessories'], 'accessories', { viewDirection: R, explode: [0, 0.3, 0.2], care: 'Sprawdź mocowanie przed jazdą.' }),

  part('motor', 'Silnik', ['ebike'], 'electric', { explode: [0.02, -0.26, 0], serviceInterval: every(12, 2500), care: 'Nie myj myjką ciśnieniową. Obudowę czyść wilgotną szmatką.', specFields: ['Moment obrotowy', 'Moc'] }),
  part('battery', 'Akumulator', ['ebike'], 'electric', { explode: [0.16, -0.18, 0], serviceInterval: every(12, null), care: 'Przechowuj naładowany do 40–60%, w temperaturze pokojowej.', specFields: ['Pojemność', 'Cykle ładowania'] }),
  part('motor_controller', 'Sterownik silnika', ['ebike'], 'electric', { explode: [0.02, -0.26, 0.1], serviceInterval: every(12, null), care: 'Kody błędów odczytuje serwis.', specFields: ['Wersja oprogramowania'] }),
  part('display_unit', 'Wyświetlacz e-bike', ['ebike', 'cockpit'], 'electric', { viewDirection: RIDER, explode: [0.2, 0.42, 0], serviceInterval: every(12, null), care: 'Styki czyść suchą szmatką.', specFields: ['Wersja oprogramowania'] }),
  part('wiring', 'Wiązka przewodów', ['ebike'], 'electric', { serviceInterval: every(12, null), care: 'Sprawdź wtyczki po myciu roweru.' }),
  part('charging_port', 'Gniazdo ładowania', ['ebike'], 'electric', { viewDirection: L, explode: [-0.02, 0, -0.2], serviceInterval: every(12, null), care: 'Zamykaj zaślepkę po ładowaniu.' }),
  part('torque_sensor', 'Czujnik momentu', ['ebike'], 'electric', { serviceInterval: every(12, null), care: 'Nierówne wspomaganie może oznaczać potrzebę kalibracji.' }),
];

const byId = new Map(COMPONENT_REGISTRY.map((e) => [e.componentId, e]));

export const getRegistryEntry = (id: string): RegistryEntry | undefined => byId.get(id);
export function requireRegistryEntry(id: string): RegistryEntry {
  const e = byId.get(id);
  if (!e) throw new Error(`Nieznany komponent: ${id}`);
  return e;
}
export const isAssembly = (id: string) => Boolean(byId.get(id)?.children?.length);

/** Rozwija zespół do pojedynczych części. Dla pojedynczej części zwraca ją samą. */
export function leafIds(id: string): string[] {
  const e = byId.get(id);
  if (!e?.children) return [id];
  return [...new Set(e.children.flatMap(leafIds))];
}

/** Zespół, do którego należy część (pierwszy w kolejności rejestru). */
export const parentAssembly = (id: string): RegistryEntry | undefined =>
  COMPONENT_REGISTRY.find((e) => e.children?.includes(id));

/** W rowerze full tylny trójkąt zastępuje ruchomy wahacz. */
const FIXED_REAR = new Set(['rear_triangle', 'chain_stays', 'seat_stays']);
/** Części, które ma każdy rower danego rodzaju. Pozostałe wybiera serwisant. */
export const isStandardPart = (r: RegistryEntry, type: BicycleType) => !r.optional && !(type === 'full-suspension-bike' && FIXED_REAR.has(r.componentId));

const COMMON = ['front_brake_hose', 'rear_brake_hose', 'rear_derailleur', 'shifter', 'shifter_controls', 'shift_cable', 'pedals'];
const DISCS = ['front_disc', 'rear_disc'];
/** Podpowiedź przy dodawaniu roweru: części, które zwykle ma dany rodzaj. Serwisant może ją zmienić. */
export const TYPICAL_PARTS: Record<BicycleType, readonly string[]> = {
  'mountain-bike': [...COMMON, ...DISCS, 'suspension_fork'],
  'full-suspension-bike': [...COMMON, ...DISCS, 'suspension_fork', 'rear_suspension', 'rear_shock', 'shock_mounts', 'swingarm', 'rocker_link', 'suspension_bearings'],
  'trekking-bike': [...COMMON, ...DISCS, 'front_fork', 'front_derailleur', 'front_shifter', 'bell', 'lights_front', 'lights_rear', 'mudguards', 'kickstand', 'luggage_rack', 'bottle_cage'],
  'road-bike': [...COMMON, ...DISCS, 'front_fork', 'front_derailleur', 'front_shifter', 'bottle_cage'],
  'gravel-bike': [...COMMON, ...DISCS, 'front_fork', 'bottle_cage'],
  'city-bike': [...COMMON, 'front_fork', 'bell', 'lights_front', 'lights_rear', 'mudguards', 'kickstand', 'luggage_rack'],
  ebike: [...COMMON, ...DISCS, 'suspension_fork', 'motor', 'battery', 'motor_controller', 'display_unit', 'wiring', 'charging_port', 'torque_sensor'],
};

/** Adres opisu modelu 3D w plikach statycznych aplikacji. */
export const modelManifestUrl = (base: string) => (model3DId: string) => `${base}models/bicycles/${encodeURIComponent(model3DId)}/manifest.json`;
