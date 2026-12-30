/** Praca warsztatu: zapisy na serwis, kalendarz i karta serwisowa. */
import { z } from 'zod';
import { id, isoDate, mileage, money, phone, timestamp } from './entities';

/** Serwis działa w jednym miejscu, więc dzień i godzina zawsze oznaczają czas w Polsce. */
export const SHOP_TIME_ZONE = 'Europe/Warsaw';
export const shopDay = (at: Date) => at.toLocaleDateString('sv-SE', { timeZone: SHOP_TIME_ZONE });
export const shopHour = (at: Date) => at.toLocaleTimeString('sv-SE', { timeZone: SHOP_TIME_ZONE, hour: '2-digit', minute: '2-digit' });
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** 0 to poniedziałek, 6 to niedziela. */
export const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
export const WEEKDAYS = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota', 'Niedziela'] as const;

/** Dni ustawowo wolne w Polsce. Wielkanoc według algorytmu Meeusa. */
export function holidayName(day: string): string | null {
  const y = Number(day.slice(0, 4));
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  const easter = `${y}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
  const fixed: Record<string, string> = {
    '01-01': 'Nowy Rok', '01-06': 'Trzech Króli', '05-01': 'Święto Pracy', '05-03': 'Święto Konstytucji 3 Maja', '08-15': 'Wniebowzięcie NMP', '11-01': 'Wszystkich Świętych', '11-11': 'Święto Niepodległości',
    '12-25': 'Boże Narodzenie', '12-26': 'Boże Narodzenie', ...(y >= 2025 ? { '12-24': 'Wigilia' } : {}),
  };
  return fixed[day.slice(5)] ?? { [easter]: 'Wielkanoc', [addDays(easter, 1)]: 'Poniedziałek Wielkanocny', [addDays(easter, 49)]: 'Zielone Świątki', [addDays(easter, 60)]: 'Boże Ciało' }[day] ?? null;
}

/* ---- Zasady zapisów ---- */

export const hour = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Podaj godzinę, na przykład 09:30');
export const bookingRulesSchema = z.object({
  enabled: z.boolean(),
  /** Ile rowerów serwis przyjmuje jednego dnia. Klient nie zapisze się ponad limit, a serwisant może. */
  dailyLimit: z.number().int('Podaj liczbę całkowitą').min(1, 'Co najmniej 1').max(50, 'Najwyżej 50'),
  /** Z jakim wyprzedzeniem klient może się zapisać. 1 oznacza najwcześniej jutro. */
  leadDays: z.number().int('Podaj liczbę całkowitą').min(0, 'Co najmniej 0').max(30, 'Najwyżej 30'),
  /** Od poniedziałku do niedzieli. Null oznacza dzień bez przyjęć. */
  days: z.array(z.object({ from: hour, to: hour }).refine((d) => d.to > d.from, { path: ['to'], message: 'Koniec musi być po początku' }).nullable()).length(7),
  /** Urlopy i inne wolne dni. Święta ustawowe dodajemy sami. */
  closed: z.array(isoDate).max(200),
});
export type BookingRules = z.infer<typeof bookingRulesSchema>;
/** Godziny są takie jak na stronie serwisu. Limit dzienny to wartość startowa do zmiany w ustawieniach. */
export const DEFAULT_BOOKING: BookingRules = {
  enabled: true, dailyLimit: 6, leadDays: 1, closed: [],
  days: [...Array.from({ length: 5 }, () => ({ from: '09:00', to: '18:00' })), { from: '10:00', to: '13:00' }, null],
};
export const BOOKING_HORIZON_DAYS = 60;
export const SLOT_MINUTES = 30;
export function closedReason(rules: BookingRules, day: string): string | null {
  return holidayName(day) ?? (rules.closed.includes(day) ? 'Dzień wolny' : rules.days[weekday(day)] ? null : 'Nieczynne');
}
/** Godziny oddania roweru co pół godziny. Ostatnia jest pół godziny przed zamknięciem. */
export function slotsFor(rules: BookingRules, day: string): string[] {
  const open = rules.days[weekday(day)];
  if (!open || closedReason(rules, day)) return [];
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const out: string[] = [];
  for (let m = minutes(open.from); m + SLOT_MINUTES <= minutes(open.to); m += SLOT_MINUTES) out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  return out;
}

/* ---- Wizyta w kalendarzu ---- */

export const APPOINTMENT_STATUSES = ['REQUESTED', 'CONFIRMED', 'ARRIVED', 'CANCELLED'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export const APPOINTMENT_LABELS: Record<AppointmentStatus, string> = { REQUESTED: 'Czeka na potwierdzenie', CONFIRMED: 'Potwierdzona', ARRIVED: 'Rower przyjęty', CANCELLED: 'Odwołana' };
/** Osoba zapisana na szybko, na przykład przez telefon. Nie ma konta ani roweru w bazie. */
export const guestSchema = z.object({ name: z.string(), phone: z.string().nullable(), bike: z.string() });
export type Guest = z.infer<typeof guestSchema>;
/** Krok bez ceny jest tylko pracą do wykonania i nie wchodzi do kosztorysu. Cena w groszach. */
export const visitStepSchema = z.object({ id, text: z.string(), price: money.nullable() });
export type VisitStep = z.infer<typeof visitStepSchema>;
/** Wizyta ma zawsze albo rower z bazy, albo dane osoby bez konta. */
export const appointmentSchema = z.object({
  id, bicycleId: id.nullable(), guest: guestSchema.nullable(), service: z.string(), note: z.string(), day: isoDate, hour, status: z.enum(APPOINTMENT_STATUSES),
  /** Powód odwołania. */
  reason: z.string().nullable(), createdById: id, createdAt: timestamp,
  /** Widzi je tylko serwis. Starsze wizyty mają null. */
  steps: z.array(visitStepSchema).nullable(), estimateId: id.nullable(),
});
export type Appointment = z.infer<typeof appointmentSchema>;
export const takesPlace = (a: Pick<Appointment, 'status'>) => a.status !== 'CANCELLED';
export const isUpcoming = (a: Pick<Appointment, 'status' | 'day'>, today: string) => a.day >= today && (a.status === 'REQUESTED' || a.status === 'CONFIRMED');
export const ESTIMATE_STATUSES = ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'COMPLETED'] as const;
export const appointmentViewSchema = appointmentSchema.extend({ bikeLabel: z.string(), customerName: z.string(), customerPhone: z.string().nullable(), estimate: z.object({ number: z.string(), status: z.enum(ESTIMATE_STATUSES) }).nullable() });
export type AppointmentView = z.infer<typeof appointmentViewSchema>;
export const bookingDaySchema = z.object({ day: isoDate, hours: z.array(z.string()), free: z.number().int() });
export type BookingDay = z.infer<typeof bookingDaySchema>;

export const saveAppointmentInput = z.object({
  id: id.nullable(), bicycleId: id.nullable(),
  guest: z.object({ name: z.string().trim().min(2, 'Podaj imię lub nazwisko').max(120), phone, bike: z.string().trim().max(120) }).nullable().default(null),
  service: z.string().trim().min(2, 'Wybierz usługę').max(80), note: z.string().trim().max(1000), day: isoDate, hour,
}).refine((x) => (x.bicycleId === null) !== (x.guest === null), { path: ['bicycleId'], message: 'Wybierz rower albo wpisz osobę bez konta' });
export type SaveAppointmentInput = z.input<typeof saveAppointmentInput>;
export const cancelAppointmentInput = z.object({ id, reason: z.string().trim().max(300) });
export type CancelAppointmentInput = z.infer<typeof cancelAppointmentInput>;
export const saveVisitPlanInput = z.object({
  id, steps: z.array(z.object({ id: id.nullable(), text: z.string().trim().min(2, 'Opisz krok').max(160, 'Najwyżej 160 znaków'), price: money.nullable() })).max(40, 'Najwyżej 40 kroków'),
  /** Utwórz szkic kosztorysu dla klienta z konta. */
  estimate: z.boolean(),
});
export type SaveVisitPlanInput = z.infer<typeof saveVisitPlanInput>;
export const periodInput = z.object({ from: isoDate, to: isoDate });

/* ---- Karta serwisowa ---- */

export const CARD_STATUSES = ['RECEIVED', 'IN_PROGRESS', 'WAITING', 'READY', 'RELEASED'] as const;
export type CardStatus = (typeof CARD_STATUSES)[number];
export const CARD_LABELS: Record<CardStatus, string> = { RECEIVED: 'Przyjęty', IN_PROGRESS: 'W naprawie', WAITING: 'Wstrzymany', READY: 'Gotowy do odbioru', RELEASED: 'Wydany' };
/** Wydany rower nie wraca do pracy. Kolejna wizyta to nowa karta. */
export const CARD_NEXT: Record<CardStatus, readonly CardStatus[]> = {
  RECEIVED: ['IN_PROGRESS', 'WAITING', 'READY', 'RELEASED'], IN_PROGRESS: ['WAITING', 'READY', 'RELEASED'], WAITING: ['IN_PROGRESS', 'READY', 'RELEASED'], READY: ['IN_PROGRESS', 'RELEASED'], RELEASED: [],
};
const taskText = z.string().trim().min(2, 'Opisz zadanie').max(200, 'Najwyżej 200 znaków');
export const cardTaskSchema = z.object({ id, text: z.string(), componentId: id.nullable(), doneAt: timestamp.nullable(), doneBy: z.string().nullable() });
export type CardTask = z.infer<typeof cardTaskSchema>;
export const serviceCardSchema = z.object({
  id, bicycleId: id, number: z.string(), appointmentId: id.nullable(), serviceOrderId: id, status: z.enum(CARD_STATUSES),
  receivedOn: isoDate, promisedOn: isoDate.nullable(), mileage,
  /** Co zgłosił klient, co zostawił z rowerem i krótka notatka dla serwisanta. */
  request: z.string(), accessories: z.string(), note: z.string(),
  tasks: z.array(cardTaskSchema), technicianId: id, technicianName: z.string(), createdAt: timestamp, readyAt: timestamp.nullable(), releasedAt: timestamp.nullable(),
});
export type ServiceCard = z.infer<typeof serviceCardSchema>;
export const serviceCardViewSchema = serviceCardSchema.extend({ bikeLabel: z.string(), customerName: z.string(), customerPhone: z.string().nullable() });
export type ServiceCardView = z.infer<typeof serviceCardViewSchema>;
/** Klient widzi stan naprawy, a nie notatki i zadania serwisu. */
export const repairStateSchema = serviceCardSchema.pick({ id: true, bicycleId: true, number: true, status: true, receivedOn: true, promisedOn: true, releasedAt: true });
export type RepairState = z.infer<typeof repairStateSchema>;

/** Propozycja zadania z danych roweru. Serwisant decyduje, co trafi na kartę. */
export const TASK_SOURCES = { ISSUE: 'Zgłoszenie klienta', ESTIMATE: 'Zaakceptowany kosztorys', INSPECTION: 'Przegląd gwarancyjny', HISTORY: 'Stan części w historii' } as const;
export const taskHintSchema = z.object({ source: z.enum(['ISSUE', 'ESTIMATE', 'INSPECTION', 'HISTORY']), text: z.string(), componentId: id.nullable() });
export type TaskHint = z.infer<typeof taskHintSchema>;
export const intakeSchema = z.object({ mileage, hints: z.array(taskHintSchema), activeCard: z.string().nullable() });
export type Intake = z.infer<typeof intakeSchema>;

const cardFacts = {
  promisedOn: isoDate.nullable(), request: z.string().trim().max(1000), accessories: z.string().trim().max(300), note: z.string().trim().max(1000),
  tasks: z.array(z.object({ id: id.nullable(), text: taskText, componentId: id.nullable() })).max(40, 'Najwyżej 40 zadań'),
};
export const receiveBicycleInput = z.object({ bicycleId: id, appointmentId: id.nullable(), mileage, ...cardFacts });
export type ReceiveBicycleInput = z.infer<typeof receiveBicycleInput>;
export const saveCardInput = z.object({ id, ...cardFacts });
export type SaveCardInput = z.infer<typeof saveCardInput>;
export const setTaskInput = z.object({ cardId: id, taskId: id, done: z.boolean() });
export type SetTaskInput = z.infer<typeof setTaskInput>;
export const setCardStatusInput = z.object({ id, status: z.enum(CARD_STATUSES) });
export type SetCardStatusInput = z.infer<typeof setCardStatusInput>;
