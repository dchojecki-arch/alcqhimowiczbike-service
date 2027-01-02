import type { Bicycle, User } from '../domain/entities';
import { isAssembly, requireRegistryEntry } from '../domain/registry';
import { findChoice, inspectionState, stepItems } from '../domain/shop';
import { needsAction } from '../domain/status';
import {
  addDays, BOOKING_HORIZON_DAYS, CARD_NEXT, cancelAppointmentInput, closure, covers, isUpcoming, periodInput, receiveBicycleInput, removeDayMarkInput, saveAppointmentInput, saveCardInput, saveDayMarkInput, saveVisitPlanInput, setCardStatusInput, setTaskInput, shopHour, slotsFor, takesPlace,
  type Appointment, type AppointmentView, type BookingDay, type CardTask, type DayMark, type Intake, type RepairState, type SaveCardInput, type ServiceCard, type ServiceCardView, type TaskHint,
} from '../domain/workshop';
import { ServiceError } from './errors';
import { insertDraft } from './estimates';
import { bikeLabel as label, invalid, parse, plDate, readSettings } from './guards';
import type { ShopContext } from './shopService';
import type { Store } from './store';

const RELEASED_DAYS = 30;
const at = (a: Pick<Appointment, 'day' | 'hour'>) => `${plDate(a.day)} o ${a.hour}`;

/** Kalendarz i karta serwisowa. Każda metoda sama sprawdza uprawnienia i dostęp do roweru. */
export function createWorkshopService({ store, now, newId, guards }: Omit<ShopContext, 'photos'>) {
  const { requirePermission, bicycleFor, audit, notify, today } = guards;
  const stamp = () => now().toISOString();

  async function withOwner<T extends { bicycleId: string }>(rows: T[]) {
    const ids = [...new Set(rows.map((r) => r.bicycleId))];
    const owners = new Map(await Promise.all(ids.map(async (id) => {
      const b = (await store.get('bicycles', id))!;
      const c = (await store.get('customers', b.customerId))!;
      return [id, { bikeLabel: label(b), customerName: c.name, customerPhone: c.phone }] as const;
    })));
    return rows.map((r) => ({ ...r, ...owners.get(r.bicycleId)! }));
  }
  async function withPerson(rows: Appointment[]): Promise<AppointmentView[]> {
    const known = new Map((await withOwner(rows.flatMap((a) => (a.bicycleId ? [{ id: a.id, bicycleId: a.bicycleId }] : [])))).map((x) => [x.id, x]));
    const linked = new Map((await Promise.all(rows.flatMap((a) => (a.estimateId ? [store.get('estimates', a.estimateId)] : [])))).flatMap((e) => (e ? [[e.id, { number: e.number, status: e.status }] as const] : [])));
    return rows.map((row) => {
      const a = { ...row, estimate: (row.estimateId && linked.get(row.estimateId)) || null };
      const k = known.get(a.id), g = a.guest;
      return k ? { ...a, bikeLabel: k.bikeLabel, customerName: k.customerName, customerPhone: k.customerPhone } : { ...a, bikeLabel: g?.bike || 'Rower bez opisu', customerName: g?.name ?? '', customerPhone: g?.phone ?? null };
    });
  }
  const marksOf = async (db: Store) => (await db.find('dayMarks', {})).filter((m) => !m.removedAt);
  /** Kroki, ceny i szkic kosztorysu widzi tylko serwis. Klient dostaje gotowy kosztorys po wysłaniu. */
  const visibleTo = <T extends Appointment>(user: User, a: T): T => (user.role === 'client' ? { ...a, steps: null, estimateId: null, staffNote: null } : a);
  const ownBikes = async (user: User) => new Set((await store.find('bicycles', { customerId: user.customerId! })).map((b) => b.id));

  async function appointmentFor(user: User, id: string, db: Store) {
    const a = await db.get('appointments', id);
    if (!a) throw new ServiceError('NOT_FOUND', 'Nie znaleziono wizyty.');
    if (a.bicycleId) return { a, bike: await bicycleFor(user, a.bicycleId, db) };
    // Zapis osoby bez konta widzi tylko serwis.
    if (user.role === 'client') throw new ServiceError('NOT_FOUND', 'Nie znaleziono wizyty.');
    return { a, bike: null };
  }
  async function cardFor(user: User, id: string, db: Store) {
    const c = await db.get('serviceCards', id);
    if (!c) throw new ServiceError('NOT_FOUND', 'Nie znaleziono karty serwisowej.');
    const bike = await bicycleFor(user, c.bicycleId, db);
    if (c.status === 'RELEASED') throw new ServiceError('CONFLICT', 'Rower jest już wydany, więc tej karty nie można zmienić.');
    return { c, bike };
  }
  const activeCard = async (db: Store, bicycleId: string) => (await db.find('serviceCards', { bicycleId })).find((c) => c.status !== 'RELEASED');
  async function change(db: Store, c: ServiceCard, patch: Partial<ServiceCard>): Promise<ServiceCard> { await db.update('serviceCards', c.id, patch); return { ...c, ...patch }; }

  /** Części zadań muszą istnieć w rowerze, a wykonane zadania zachowują datę i wykonawcę. */
  async function buildTasks(db: Store, bicycleId: string, tasks: SaveCardInput['tasks'], previous: CardTask[]): Promise<CardTask[]> {
    const has = new Set((await db.find('components', { bicycleId })).map((c) => c.componentRegistryId));
    return tasks.map((t, n) => {
      if (t.componentId && !has.has(t.componentId)) throw invalid(`tasks.${n}.text`, 'Ten rower nie ma takiej części');
      const old = previous.find((p) => p.id === t.id);
      return { id: old?.id ?? newId(), text: t.text, componentId: t.componentId, doneAt: old?.doneAt ?? null, doneBy: old?.doneBy ?? null };
    });
  }
  const staff = (bike: Bicycle, title: string, body: string) => ({ customerId: null, bicycleId: bike.id, view: 'calendar' as const, title, body });
  const client = (bike: Bicycle, title: string, body: string) => ({ customerId: bike.customerId, bicycleId: bike.id, view: 'calendar' as const, title, body });

  /** Święto, dzień wolny i blokada obowiązują też serwisanta. */
  async function mustBeOpen(db: Store, day: string) {
    const shut = closure((await readSettings(db)).booking, day, await marksOf(db));
    if (shut?.locked) throw invalid('day', `Dzień jest zamknięty: ${shut.reason.toLowerCase()}. Najpierw otwórz go w kalendarzu.`);
  }

  return {
    /* ---- Urlopy i dni wolne ---- */

    /** Klient widzi tylko wolne terminy, a nie urlopy pracowników. */
    async listDayMarks(user: User, raw: unknown): Promise<DayMark[]> {
      requirePermission(user, 'workshop:manage');
      const { from, to } = parse(periodInput, raw);
      return (await marksOf(store)).filter((m) => m.fromDay <= to && m.toDay >= from).sort((a, b) => `${a.fromDay}${a.createdAt}`.localeCompare(`${b.fromDay}${b.createdAt}`));
    },
    async saveDayMark(user: User, raw: unknown): Promise<DayMark> {
      requirePermission(user, 'workshop:manage');
      const input = parse(saveDayMarkInput, raw);
      return store.transaction(async (tx) => {
        if (input.kind === 'LEAVE' && (await marksOf(tx)).some((m) => m.employee === input.employee && (covers(m, input.fromDay) || covers(input, m.fromDay)))) throw invalid('fromDay', 'Ta osoba ma już urlop w tych dniach');
        const m: DayMark = { id: newId(), ...input, createdById: user.id, createdAt: stamp(), removedAt: null };
        await tx.insert('dayMarks', m);
        await audit(tx, user, 'day.mark', 'dayMarks', m.id, `${m.kind} ${m.employee ?? ''} ${m.fromDay} - ${m.toDay}`);
        return m;
      });
    },
    async removeDayMark(user: User, raw: unknown): Promise<DayMark> {
      requirePermission(user, 'workshop:manage');
      const { id } = parse(removeDayMarkInput, raw);
      return store.transaction(async (tx) => {
        const m = await tx.get('dayMarks', id);
        if (!m || m.removedAt) throw new ServiceError('CONFLICT', 'Ten wpis został już usunięty. Odśwież kalendarz.');
        const removedAt = stamp();
        await tx.update('dayMarks', id, { removedAt });
        await audit(tx, user, 'day.unmark', 'dayMarks', id, `${m.kind} ${m.fromDay} - ${m.toDay}`);
        return { ...m, removedAt };
      });
    },

    /* ---- Zapisy ---- */

    /** Dni i godziny, na które klient może się teraz zapisać. */
    async listBookingDays(user: User): Promise<BookingDay[]> {
      requirePermission(user, 'bike:read');
      const { booking } = await readSettings(store);
      if (!booking.enabled) return [];
      const first = addDays(today(), booking.leadDays), taken = new Map<string, number>(), marks = await marksOf(store);
      for (const a of await store.find('appointments', {})) if (takesPlace(a)) taken.set(a.day, (taken.get(a.day) ?? 0) + 1);
      return Array.from({ length: BOOKING_HORIZON_DAYS }, (_, i) => addDays(first, i)).flatMap((day) => {
        const hours = slotsFor(booking, day, marks).filter((h) => day > today() || h > shopHour(now()));
        const free = booking.dailyLimit - (taken.get(day) ?? 0);
        return hours.length && free > 0 ? [{ day, hours, free }] : [];
      });
    },
    /** Klient dostaje wyłącznie wizyty swoich rowerów. */
    async listAppointments(user: User, raw: unknown): Promise<AppointmentView[]> {
      requirePermission(user, 'bike:read');
      const { from, to } = parse(periodInput, raw);
      const own = user.role === 'client' ? await ownBikes(user) : null;
      const rows = (await store.find('appointments', {})).filter((a) => a.day >= from && a.day <= to && (!own || (a.bicycleId !== null && own.has(a.bicycleId))));
      return withPerson(rows.map((a) => visibleTo(user, a)).sort((a, b) => `${a.day}${a.hour}`.localeCompare(`${b.day}${b.hour}`)));
    },
    /** Klient wysyła prośbę o termin. Serwisant zapisuje od razu, także poza limitem i godzinami przyjęć. */
    async saveAppointment(user: User, raw: unknown): Promise<Appointment> {
      const manages = user.role !== 'client';
      requirePermission(user, manages ? 'workshop:manage' : 'booking:request');
      const { id, staffNote, steps: chosen, ...input } = parse(saveAppointmentInput, raw);
      return store.transaction(async (tx) => {
        if (input.guest && !manages) throw new ServiceError('FORBIDDEN', 'Osobę bez konta może zapisać tylko serwis.');
        const bike = input.bicycleId ? await bicycleFor(user, input.bicycleId, tx) : null;
        if (input.day < today()) throw invalid('day', 'Ta data już minęła');
        if (id) {
          if (!manages) throw new ServiceError('FORBIDDEN', 'Aby zmienić termin, odwołaj wizytę i zapisz się ponownie.');
          const { a } = await appointmentFor(user, id, tx);
          if (a.status !== 'REQUESTED' && a.status !== 'CONFIRMED') throw new ServiceError('CONFLICT', 'Tej wizyty nie można już zmienić.');
          if (a.bicycleId !== input.bicycleId) throw invalid('bicycleId', 'Wizyta dotyczy innego roweru');
          if (input.day !== a.day) await mustBeOpen(tx, input.day);
          const patch = { ...input, status: 'CONFIRMED' as const, staffNote: staffNote === undefined ? a.staffNote : staffNote || null, steps: a.steps };
          // Zmiana usługi zmienia też jej krok, chyba że powstał już kosztorys.
          if (input.service !== a.service && !a.estimateId && a.steps) { const price = findChoice(await readSettings(tx), input.service)?.price ?? null; patch.steps = a.steps.map((s) => (s.text === a.service ? { ...s, text: input.service, price } : s)); }
          const next: Appointment = { ...a, ...patch };
          await tx.update('appointments', id, patch);
          const moved = a.day !== next.day || a.hour !== next.hour;
          if (bike && (moved || a.status === 'REQUESTED')) await notify(tx, client(bike, moved ? 'Nowy termin serwisu' : 'Termin serwisu potwierdzony', `${next.service}, ${label(bike)}. Zapraszamy ${at(next)}.`), { outside: true });
          await audit(tx, user, 'appointment.update', 'appointments', id, `${a.day} ${a.hour} -> ${next.day} ${next.hour}, ${next.service}`);
          return next;
        }
        if (!manages && bike) {
          const { booking } = await readSettings(tx);
          if (!booking.enabled) throw new ServiceError('INVALID', 'Zapisy przez aplikację są wyłączone. Zadzwoń do serwisu.');
          if ((await tx.find('appointments', { bicycleId: bike.id })).some((a) => isUpcoming(a, today()))) throw new ServiceError('CONFLICT', 'Ten rower ma już umówioną wizytę. Odwołaj ją, żeby wybrać inny termin.');
          if (await activeCard(tx, bike.id)) throw new ServiceError('CONFLICT', 'Ten rower jest teraz w serwisie.');
          const first = addDays(today(), booking.leadDays);
          if (input.day < first || input.day > addDays(first, BOOKING_HORIZON_DAYS - 1)) throw invalid('day', 'Wybierz dzień z listy');
          const marks = await marksOf(tx), shut = closure(booking, input.day, marks);
          if (shut) throw invalid('day', `Tego dnia nie przyjmujemy rowerów: ${shut.reason.toLowerCase()}`);
          if (!slotsFor(booking, input.day, marks).includes(input.hour) || (input.day === today() && input.hour <= shopHour(now()))) throw invalid('hour', 'Wybierz godzinę z listy');
          if ((await tx.find('appointments', { day: input.day })).filter(takesPlace).length >= booking.dailyLimit) throw invalid('day', 'Ostatnie miejsce tego dnia właśnie zajęto. Wybierz inny dzień.');
        }
        if (manages) await mustBeOpen(tx, input.day);
        const known = findChoice(await readSettings(tx), input.service);
        const steps = manages && chosen ? chosen.map((s) => ({ ...s, id: newId() })) : known ? [{ id: newId(), text: known.name, price: known.price }] : null;
        const a: Appointment = { id: newId(), ...input, status: manages ? 'CONFIRMED' : 'REQUESTED', reason: null, createdById: user.id, createdAt: stamp(), steps, estimateId: null, staffNote: (manages && staffNote) || null };
        await tx.insert('appointments', a);
        if (!bike) { /* Osoba bez konta nie dostaje powiadomień. */ }
        else if (manages) await notify(tx, client(bike, 'Umówiliśmy serwis', `${a.service}, ${label(bike)}. Zapraszamy ${at(a)}.`), { outside: true });
        else await notify(tx, staff(bike, 'Klient prosi o termin', `${a.service}, ${label(bike)}, ${at(a)}.${a.note ? ` Uwaga: ${a.note}` : ''}`));
        await audit(tx, user, 'appointment.create', 'appointments', a.id, `${a.day} ${a.hour}, ${a.service}`);
        return visibleTo(user, a);
      });
    },
    async cancelAppointment(user: User, raw: unknown): Promise<Appointment> {
      requirePermission(user, user.role === 'client' ? 'booking:request' : 'workshop:manage');
      const { id, reason } = parse(cancelAppointmentInput, raw);
      return store.transaction(async (tx) => {
        const { a, bike } = await appointmentFor(user, id, tx);
        if (a.status !== 'REQUESTED' && a.status !== 'CONFIRMED') throw new ServiceError('CONFLICT', 'Tej wizyty nie można już odwołać.');
        const patch = { status: 'CANCELLED' as const, reason: reason || null };
        await tx.update('appointments', id, patch);
        const body = bike ? `${a.service}, ${label(bike)}, ${at(a)}.${reason ? ` Powód: ${reason}` : ''}` : '';
        if (!bike) { /* Osoba bez konta nie dostaje powiadomień. */ }
        else if (user.role === 'client') await notify(tx, staff(bike, 'Klient odwołał wizytę', body));
        // Porządkowanie dawnych wizyt nie powinno wysyłać klientowi SMS-a.
        else if (a.day >= today()) await notify(tx, client(bike, 'Serwis odwołał wizytę', body), { outside: true });
        await audit(tx, user, 'appointment.cancel', 'appointments', id, reason);
        return visibleTo(user, { ...a, ...patch });
      });
    },
    /** Kroki serwisowe z cenami. Szkic kosztorysu i otwarta karta idą za zmianami, a wysłany kosztorys zostaje taki, jaki widział klient. */
    async saveVisitPlan(user: User, raw: unknown): Promise<AppointmentView> {
      requirePermission(user, 'workshop:manage');
      const input = parse(saveVisitPlanInput, raw);
      const saved = await store.transaction(async (tx) => {
        const { a, bike } = await appointmentFor(user, input.id, tx);
        if (a.status === 'CANCELLED') throw new ServiceError('CONFLICT', 'Ta wizyta jest odwołana.');
        const before = a.steps ?? [], known = new Set(before.map((s) => s.id));
        const steps = input.steps.map((s) => ({ ...s, id: s.id && known.has(s.id) ? s.id : newId() }));
        const items = stepItems(steps), staffNote = input.staffNote === undefined ? a.staffNote : input.staffNote || null;
        const linked = a.estimateId ? await tx.get('estimates', a.estimateId) : null;
        let estimateId = a.estimateId;
        if (linked?.status === 'DRAFT') {
          // Pozycje dopisane ręcznie w kosztorysie zostają.
          const names = new Set([...before, ...steps].map((s) => s.text));
          const next = [...items, ...linked.items.filter((i) => !names.has(i.name))];
          if (next.length) await tx.update('estimates', linked.id, { items: next });
        } else if (input.estimate) {
          if (!bike) throw new ServiceError('INVALID', 'Kosztorys do akceptacji wymaga klienta z kontem. Dla tej osoby pobierz PDF.');
          if (linked) throw new ServiceError('CONFLICT', `Ta wizyta ma już kosztorys ${linked.number}.`);
          if (!items.length) throw new ServiceError('INVALID', 'Dodaj cenę do co najmniej jednego kroku.');
          estimateId = (await insertDraft(tx, user, { guards, now, newId }, { bicycleId: bike.id, diagnosis: `Wizyta ${plDate(a.day)}: ${a.service}`, items, validUntil: null })).id;
        }
        const card = bike && a.status === 'ARRIVED' ? (await tx.find('serviceCards', { appointmentId: a.id }))[0] : undefined;
        if (card && card.status !== 'RELEASED') {
          const fresh = new Map(steps.map((s) => [s.id, s.text])), old = new Map(before.map((s) => [s.id, s.text])), present = new Set(card.tasks.map((t) => t.id));
          // Wykonanego zadania nie usuwamy, a tekst poprawiony na karcie zostaje, jeśli krok się nie zmienił.
          const kept = card.tasks.filter((t) => t.doneAt || !old.has(t.id) || fresh.has(t.id)).map((t) => (fresh.has(t.id) && fresh.get(t.id) !== old.get(t.id) ? { ...t, text: fresh.get(t.id)! } : t));
          await tx.update('serviceCards', card.id, { ...(card.note === (a.staffNote ?? '') ? { note: staffNote ?? '' } : {}), tasks: [...kept, ...steps.filter((s) => !old.has(s.id) && !present.has(s.id)).map((s) => ({ id: s.id, text: s.text, componentId: null, doneAt: null, doneBy: null }))] });
        }
        await tx.update('appointments', a.id, { steps, estimateId, staffNote });
        await audit(tx, user, 'appointment.plan', 'appointments', a.id, `Kroki: ${before.length} -> ${steps.length}`);
        return { ...a, steps, estimateId, staffNote };
      });
      return (await withPerson([saved]))[0]!;
    },
    /** Przypomnienie dzień przed wizytą. Stały identyfikator nie dopuszcza duplikatu. */
    async remindVisits(): Promise<void> {
      for (const a of await store.find('appointments', { day: addDays(today(), 1), status: 'CONFIRMED' })) if (a.bicycleId) await store.transaction(async (tx) => {
        const id = `visit_${a.day}_${a.id}`.slice(0, 80);
        if (await tx.get('notifications', id)) return;
        const bike = (await tx.get('bicycles', a.bicycleId!))!;
        await notify(tx, client(bike, 'Jutro serwis roweru', `${a.service}, ${label(bike)}. Zapraszamy ${at(a)}.`), { id, outside: true });
      });
    },

    /* ---- Karta serwisowa ---- */

    /** Rowery w serwisie oraz wydane w ostatnich 30 dniach. */
    async listServiceCards(user: User): Promise<ServiceCardView[]> {
      requirePermission(user, 'workshop:manage');
      const since = addDays(today(), -RELEASED_DAYS);
      const rows = (await store.find('serviceCards', {})).filter((c) => !c.releasedAt || c.releasedAt.slice(0, 10) >= since);
      return withOwner(rows.sort((a, b) => (a.promisedOn ?? '9999').localeCompare(b.promisedOn ?? '9999') || a.createdAt.localeCompare(b.createdAt)));
    },
    /** To samo dla klienta, ale bez notatek i zadań serwisu. */
    async listRepairs(user: User): Promise<RepairState[]> {
      requirePermission(user, 'booking:request');
      const rows = (await Promise.all([...await ownBikes(user)].map((bicycleId) => store.find('serviceCards', { bicycleId })))).flat();
      return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(({ id, bicycleId, number, status, receivedOn, promisedOn, releasedAt }) => ({ id, bicycleId, number, status, receivedOn, promisedOn, releasedAt }));
    },
    /** Podpowiada zadania z tego, co aplikacja już wie o rowerze. */
    async getIntake(user: User, bicycleId: string): Promise<Intake> {
      requirePermission(user, 'workshop:manage');
      const bike = await bicycleFor(user, bicycleId);
      const [issues, estimates, inspections, components, card] = await Promise.all([
        store.find('issues', { bicycleId, status: 'OPEN' }), store.find('estimates', { bicycleId, status: 'ACCEPTED' }), store.find('inspections', { bicycleId, doneAt: null }), store.find('components', { bicycleId }), activeCard(store, bicycleId),
      ]);
      const name = (id: string) => requireRegistryEntry(id).displayName;
      const cut = (s: string) => (s.length > 200 ? `${s.slice(0, 199)}…` : s);
      const hints: TaskHint[] = [
        ...issues.map((i): TaskHint => ({ source: 'ISSUE', text: cut(`${name(i.componentId)}: ${i.description}`), componentId: i.componentId })),
        ...estimates.flatMap((e) => e.items.map((i): TaskHint => ({ source: 'ESTIMATE', text: cut(`${i.name}${i.quantity > 1 ? ` × ${i.quantity}` : ''} (${e.number})`), componentId: i.componentId }))),
        ...inspections.filter((i) => ['SOON', 'OVERDUE'].includes(inspectionState(i, today(), bike.mileage))).map((i): TaskHint => ({ source: 'INSPECTION', text: cut(`${i.name}, termin ${plDate(i.dueDate)}`), componentId: null })),
      ];
      const covered = new Set(hints.map((h) => h.componentId));
      const verb = { ATTENTION: 'Sprawdź', WORN: 'Uzgodnij wymianę', REPAIR: 'Uzgodnij naprawę' } as Record<string, string>;
      for (const c of components) if (needsAction(c.status) && !isAssembly(c.componentRegistryId) && !covered.has(c.componentRegistryId))
        hints.push({ source: 'HISTORY', text: `${verb[c.status]}: ${name(c.componentRegistryId).toLowerCase()}`, componentId: c.componentRegistryId });
      return { mileage: bike.mileage, hints, activeCard: card?.number ?? null };
    },
    /** Przyjęcie roweru otwiera kartę i zlecenie, do którego trafiają wpisy z tej wizyty. */
    async receiveBicycle(user: User, raw: unknown): Promise<ServiceCard> {
      requirePermission(user, 'workshop:manage');
      const { appointmentId, tasks, ...input } = parse(receiveBicycleInput, raw);
      if (input.promisedOn && input.promisedOn < today()) throw invalid('promisedOn', 'Ta data już minęła');
      return store.transaction(async (tx) => {
        const bike = await bicycleFor(user, input.bicycleId, tx);
        const open = await activeCard(tx, bike.id);
        if (open) throw new ServiceError('CONFLICT', `Ten rower jest już w serwisie, karta ${open.number}.`);
        if (input.mileage < bike.mileage) throw invalid('mileage', `Ostatni zapisany przebieg to ${bike.mileage} km`);
        let planned: CardTask[] = [];
        if (appointmentId) {
          const { a } = await appointmentFor(user, appointmentId, tx);
          if ((a.bicycleId && a.bicycleId !== bike.id) || (a.status !== 'REQUESTED' && a.status !== 'CONFIRMED')) throw new ServiceError('CONFLICT', 'Ta wizyta się zmieniła. Odśwież kalendarz.');
          planned = (a.steps ?? []).map((s) => ({ id: s.id, text: s.text, componentId: null, doneAt: null, doneBy: null }));
          // Szybki zapis dostaje rower z bazy dopiero przy przyjęciu.
          await tx.update('appointments', a.id, { status: 'ARRIVED', bicycleId: bike.id, guest: null });
        }
        const prefix = `S/${today().slice(0, 4)}/`;
        const last = Math.max(0, ...(await tx.find('serviceCards', {})).filter((c) => c.number.startsWith(prefix)).map((c) => Number(c.number.slice(prefix.length))));
        const number = `${prefix}${String(last + 1).padStart(4, '0')}`;
        const serviceOrderId = newId();
        await tx.insert('orders', { id: serviceOrderId, bicycleId: bike.id, number, title: 'Wizyta w serwisie', openedAt: today(), status: 'OPEN' });
        const c: ServiceCard = { id: newId(), number, appointmentId, serviceOrderId, status: 'RECEIVED', receivedOn: today(), ...input, tasks: await buildTasks(tx, bike.id, tasks, planned), technicianId: user.id, technicianName: user.name, createdAt: stamp(), readyAt: null, releasedAt: null };
        await tx.insert('serviceCards', c);
        if (input.mileage > bike.mileage) await tx.update('bicycles', bike.id, { mileage: input.mileage });
        await notify(tx, client(bike, 'Przyjęliśmy rower na serwis', `${label(bike)}, karta ${number}.${c.promisedOn ? ` Planowany odbiór: ${plDate(c.promisedOn)}.` : ''}`));
        await audit(tx, user, 'card.create', 'serviceCards', c.id, `${number}, zadania: ${c.tasks.length}`);
        return c;
      });
    },
    async saveServiceCard(user: User, raw: unknown): Promise<ServiceCard> {
      requirePermission(user, 'workshop:manage');
      const { id, tasks, ...facts } = parse(saveCardInput, raw);
      return store.transaction(async (tx) => {
        const { c, bike } = await cardFor(user, id, tx);
        if (facts.promisedOn && facts.promisedOn !== c.promisedOn && facts.promisedOn < today()) throw invalid('promisedOn', 'Ta data już minęła');
        const next = await change(tx, c, { ...facts, tasks: await buildTasks(tx, bike.id, tasks, c.tasks) });
        if (next.promisedOn && next.promisedOn !== c.promisedOn) await notify(tx, client(bike, 'Planowany odbiór roweru', `${label(bike)}: ${plDate(next.promisedOn)}.`));
        await audit(tx, user, 'card.update', 'serviceCards', id, `Zadania: ${c.tasks.length} -> ${next.tasks.length}, odbiór: ${next.promisedOn ?? 'brak'}`);
        return next;
      });
    },
    async setCardTask(user: User, raw: unknown): Promise<ServiceCard> {
      requirePermission(user, 'workshop:manage');
      const { cardId, taskId, done } = parse(setTaskInput, raw);
      return store.transaction(async (tx) => {
        const { c } = await cardFor(user, cardId, tx);
        if (!c.tasks.some((t) => t.id === taskId)) throw new ServiceError('CONFLICT', 'To zadanie zniknęło z karty. Odśwież widok.');
        // Pierwsze odhaczone zadanie oznacza, że praca się zaczęła.
        return change(tx, c, { tasks: c.tasks.map((t) => (t.id === taskId ? { ...t, doneAt: done ? stamp() : null, doneBy: done ? user.name : null } : t)), ...(done && c.status === 'RECEIVED' ? { status: 'IN_PROGRESS' as const } : {}) });
      });
    },
    async setCardStatus(user: User, raw: unknown): Promise<ServiceCard> {
      requirePermission(user, 'workshop:manage');
      const { id, status } = parse(setCardStatusInput, raw);
      return store.transaction(async (tx) => {
        const { c, bike } = await cardFor(user, id, tx);
        if (!CARD_NEXT[c.status].includes(status)) throw new ServiceError('CONFLICT', 'Stan karty się zmienił. Odśwież widok.');
        const next = await change(tx, c, { status, readyAt: status === 'READY' ? stamp() : status === 'RELEASED' ? c.readyAt : null, releasedAt: status === 'RELEASED' ? stamp() : null });
        if (status === 'READY') await notify(tx, client(bike, 'Rower jest gotowy do odbioru', `${label(bike)}, karta ${c.number}. Zapraszamy w godzinach otwarcia serwisu.`), { outside: true });
        if (status === 'RELEASED') await tx.update('orders', c.serviceOrderId, { status: 'CLOSED' });
        await audit(tx, user, 'card.status', 'serviceCards', id, `${c.status} -> ${status}`);
        return next;
      });
    },
  };
}
