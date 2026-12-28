import type { Bicycle, BicycleComponent, User } from '../domain/entities';
import { COMPONENT_REGISTRY, isStandardPart, getRegistryEntry, requireRegistryEntry } from '../domain/registry';
import {
  addWarrantyInput, completeInspectionInput, contactInput, createBicycleInput, decideEstimateInput, DEFAULT_SETTINGS, earnsStamp, estimateRefInput, estimateTotal, inspectionState, loyaltyInput, messageInput,
  saveComponentInput, saveEstimateInput, shopSettingsSchema,
  type Access, type Channels, type CustomerRow, type DeliveryView, type Estimate, type LoyaltyCard, type Notification, type Passport, type ShopInfo, type ShopSettings, type WarrantyInspection, type WarrantyView,
} from '../domain/shop';
import { revokeSessions } from './auth';
import { ServiceError } from './errors';
import { parse, type Guards } from './guards';
import { hashPassword, newBikeNumber, newPassword } from './passwords';
import type { Store } from './store';

const zloty = (grosze: number) => `${(grosze / 100).toFixed(2).replace('.', ',')} zł`;
const plDate = (d: string) => d.split('-').reverse().join('.');

/** Usuwa z opisów dane kontaktowe i nazwisko właściciela, bo paszport trafia do obcej osoby. */
export function scrubPersonal(text: string, ownerName: string): string {
  let out = text.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[usunięto]').replace(/(?<!\d)(?:\+?48[\s-]?)?\d{3}[\s-]?\d{3}[\s-]?\d{3}(?!\d)/g, '[usunięto]');
  for (const word of ownerName.split(/\s+/).filter((w) => w.length > 2)) out = out.replace(new RegExp(`(?<!\\p{L})${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'giu'), '[usunięto]');
  return out;
}

export interface ShopContext { store: Store; now: () => Date; newId: () => string; guards: Guards; passwordIterations?: number }

/** Obsługa klienta w serwisie. Każda metoda sama sprawdza uprawnienia i dostęp do roweru. */
export function createShopService({ store, now, newId, guards, passwordIterations }: ShopContext) {
  const { requirePermission, bicycleFor, audit, notify, today, channels } = guards;
  const settings = async (db: Store = store): Promise<ShopSettings> => (await db.get('settings', 'shop'))?.data ?? DEFAULT_SETTINGS;
  const label = (b: Bicycle) => `${b.brand} ${b.model}`;
  const year = () => now().getUTCFullYear();
  const invalid = (field: string, message: string) => new ServiceError('INVALID', 'Popraw zaznaczone pola.', { [field]: message });

  async function estimateFor(user: User, id: string, db: Store) {
    const e = await db.get('estimates', id);
    if (!e || (user.role === 'client' && e.status === 'DRAFT')) throw new ServiceError('NOT_FOUND', 'Nie znaleziono kosztorysu.');
    return { e, bike: await bicycleFor(user, e.bicycleId, db) };
  }
  const mustBe = (e: Estimate, ...allowed: Estimate['status'][]) => {
    if (!allowed.includes(e.status)) throw new ServiceError('CONFLICT', 'Stan kosztorysu się zmienił. Odśwież widok.');
  };
  async function change(db: Store, e: Estimate, patch: Partial<Estimate>): Promise<Estimate> {
    await db.update('estimates', e.id, patch);
    return { ...e, ...patch };
  }
  /** Jedna usługa daje najwyżej jedną pieczątkę: pilnuje tego także unikalny `sourceId` w bazie. */
  async function stamp(db: Store, bike: Bicycle, note: string, sourceId: string) {
    if ((await db.find('loyaltyEvents', { sourceId })).length) return;
    await db.insert('loyaltyEvents', { id: newId(), customerId: bike.customerId, points: 1, note, sourceId, createdAt: now().toISOString() });
  }

  async function warranties(bicycleId: string): Promise<WarrantyView[]> {
    const [rows, all] = await Promise.all([store.find('warranties', { bicycleId }), store.find('inspections', { bicycleId })]);
    return rows.sort((a, b) => b.endsAt.localeCompare(a.endsAt)).map((w) => ({ ...w, inspections: all.filter((i) => i.warrantyId === w.id).sort((a, b) => a.dueDate.localeCompare(b.dueDate)) }));
  }

  /** Bieżące wersje wpisów, bez wcześniejszych korekt. */
  async function passportSource(bicycleId: string) {
    const [components, history, recommendations] = await Promise.all([store.find('components', { bicycleId }), store.find('history', { bicycleId }), store.find('recommendations', { bicycleId, status: 'OPEN' })]);
    const old = new Set(history.map((h) => h.supersedesId));
    return { components: components.filter((c) => getRegistryEntry(c.componentRegistryId)), entries: history.filter((h) => !old.has(h.id)).sort((a, b) => b.serviceDate.localeCompare(a.serviceDate)), recommendations };
  }

  /** Przypomnienie o przeglądzie powstaje przy odczycie. Stały identyfikator nie dopuszcza duplikatu. */
  async function remindInspections(customerId: string) {
    const due: { i: WarrantyInspection; bike: Bicycle; id: string }[] = [];
    for (const bike of await store.find('bicycles', { customerId })) for (const i of await store.find('inspections', { bicycleId: bike.id, doneAt: null })) {
      const state = inspectionState(i, today(), bike.mileage);
      if (state === 'SOON' || state === 'OVERDUE') due.push({ i, bike, id: `due_${state}_${i.id}`.slice(0, 80) });
    }
    if (!due.length) return;
    const known = new Set((await store.find('notifications', { customerId })).map((n) => n.id));
    const fresh = due.filter((d) => !known.has(d.id));
    if (fresh.length) await store.transaction(async (tx) => {
      for (const { i, bike, id } of fresh) if (!(await tx.get('notifications', id)))
        await notify(tx, { customerId, bicycleId: bike.id, view: 'passport', title: id.startsWith('due_OVERDUE') ? 'Minął termin przeglądu gwarancyjnego' : 'Zbliża się przegląd gwarancyjny', body: `${i.name}, ${label(bike)}. Termin: ${plDate(i.dueDate)}${i.dueMileage !== null ? ` lub ${i.dueMileage} km` : ''}.` }, { id, outside: true });
    });
  }

  return {
    /* ---- Ustawienia ---- */

    /** Dane widoczne przed logowaniem. */
    getPublicInfo: async (): Promise<ShopInfo> => (await settings()).info,
    async getSettings(user: User): Promise<ShopSettings> { requirePermission(user, 'bike:read'); return settings(); },
    async saveSettings(user: User, raw: unknown): Promise<ShopSettings> {
      requirePermission(user, 'shop:manage');
      const data = parse(shopSettingsSchema, raw);
      return store.transaction(async (tx) => {
        if (await tx.get('settings', 'shop')) await tx.update('settings', 'shop', { data }); else await tx.insert('settings', { id: 'shop', data });
        await audit(tx, user, 'settings.save', 'settings', 'shop', 'Zmiana ustawień serwisu');
        return data;
      });
    },

    /* ---- Kosztorysy ---- */

    /** Klient nie widzi szkiców. */
    async listEstimates(user: User, bicycleId: string): Promise<Estimate[]> {
      await bicycleFor(user, bicycleId);
      return (await store.find('estimates', { bicycleId })).filter((e) => user.role !== 'client' || e.status !== 'DRAFT').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async saveEstimate(user: User, raw: unknown): Promise<Estimate> {
      requirePermission(user, 'estimate:write');
      const input = parse(saveEstimateInput, raw);
      if (input.validUntil && input.validUntil < today()) throw invalid('validUntil', 'Ta data już minęła');
      return store.transaction(async (tx) => {
        await bicycleFor(user, input.bicycleId, tx);
        const has = new Set((await tx.find('components', { bicycleId: input.bicycleId })).map((c) => c.componentRegistryId));
        input.items.forEach((i, n) => { if (i.componentId && !has.has(i.componentId)) throw invalid(`items.${n}.componentId`, 'Ten rower nie ma takiej części'); });
        const facts = { diagnosis: input.diagnosis, items: input.items, validUntil: input.validUntil, technicianId: user.id, technicianName: user.name };
        if (input.id) {
          const { e } = await estimateFor(user, input.id, tx);
          if (e.bicycleId !== input.bicycleId) throw new ServiceError('NOT_FOUND', 'Nie znaleziono kosztorysu.');
          mustBe(e, 'DRAFT');
          return change(tx, e, facts);
        }
        const prefix = `K/${year()}/`;
        const next = Math.max(0, ...(await tx.find('estimates', {})).filter((x) => x.number.startsWith(prefix)).map((x) => Number(x.number.slice(prefix.length)))) + 1;
        const e: Estimate = { id: newId(), bicycleId: input.bicycleId, number: `${prefix}${String(next).padStart(4, '0')}`, status: 'DRAFT', revision: 0, serviceOrderId: null, createdAt: now().toISOString(), sentAt: null, decidedAt: null, decisionNote: null, completedAt: null, ...facts };
        await tx.insert('estimates', e);
        await audit(tx, user, 'estimate.create', 'estimates', e.id, e.number);
        return e;
      });
    },
    async sendEstimate(user: User, raw: unknown): Promise<Estimate> {
      requirePermission(user, 'estimate:write');
      const { id } = parse(estimateRefInput, raw);
      return store.transaction(async (tx) => {
        const { e, bike } = await estimateFor(user, id, tx);
        mustBe(e, 'DRAFT');
        if (e.validUntil && e.validUntil < today()) throw invalid('validUntil', 'Termin ważności już minął');
        const next = await change(tx, e, { status: 'SENT', revision: e.revision + 1, sentAt: now().toISOString(), decidedAt: null, decisionNote: null });
        await notify(tx, { customerId: bike.customerId, bicycleId: bike.id, view: 'estimates', title: 'Kosztorys czeka na Twoją decyzję', body: `${label(bike)}, ${zloty(estimateTotal(e))}. Sprawdź listę części i zdecyduj, czy naprawiamy.` }, { outside: true });
        await audit(tx, user, 'estimate.send', 'estimates', e.id, `Wersja ${next.revision}, ${zloty(estimateTotal(e))}: ${JSON.stringify(e.items)}`);
        return next;
      });
    },
    /** Wysłanego kosztorysu nie da się zmienić po cichu. Trzeba go wycofać, a klient dostaje o tym wiadomość. */
    async withdrawEstimate(user: User, raw: unknown): Promise<Estimate> {
      requirePermission(user, 'estimate:write');
      const { id } = parse(estimateRefInput, raw);
      return store.transaction(async (tx) => {
        const { e, bike } = await estimateFor(user, id, tx);
        mustBe(e, 'SENT', 'REJECTED');
        const next = await change(tx, e, { status: 'DRAFT' });
        if (e.status === 'SENT') await notify(tx, { customerId: bike.customerId, bicycleId: bike.id, view: 'estimates', title: 'Serwis poprawia kosztorys', body: `Kosztorys ${e.number} wróci do Ciebie po zmianach.` });
        await audit(tx, user, 'estimate.withdraw', 'estimates', e.id, `Wersja ${e.revision}`);
        return next;
      });
    },
    /** Decyduje wyłącznie klient. Akceptacja otwiera zlecenie naprawy. */
    async decideEstimate(user: User, raw: unknown): Promise<Estimate> {
      requirePermission(user, 'estimate:decide');
      const input = parse(decideEstimateInput, raw);
      return store.transaction(async (tx) => {
        const { e, bike } = await estimateFor(user, input.id, tx);
        mustBe(e, 'SENT');
        if (e.revision !== input.revision) throw new ServiceError('CONFLICT', 'Serwis zmienił ten kosztorys. Odśwież widok i sprawdź nową wersję.');
        if (input.accept && e.validUntil && e.validUntil < today()) throw new ServiceError('INVALID', 'Ten kosztorys stracił ważność. Poproś serwis o nowy.');
        let serviceOrderId: string | null = null;
        if (input.accept) {
          serviceOrderId = newId();
          await tx.insert('orders', { id: serviceOrderId, bicycleId: bike.id, number: e.number.replace('K/', 'Z/'), title: `Naprawa według kosztorysu ${e.number}`, openedAt: today(), status: 'OPEN' });
        }
        const next = await change(tx, e, { status: input.accept ? 'ACCEPTED' : 'REJECTED', decidedAt: now().toISOString(), decisionNote: input.note || null, serviceOrderId });
        await notify(tx, { customerId: null, bicycleId: bike.id, view: 'estimates', title: input.accept ? 'Klient zaakceptował kosztorys' : 'Klient odrzucił kosztorys', body: `${e.number}, ${label(bike)}, ${zloty(estimateTotal(e))}.${input.note ? ` Uwaga klienta: ${input.note}` : ''}` });
        await audit(tx, user, input.accept ? 'estimate.accept' : 'estimate.reject', 'estimates', e.id, `Wersja ${e.revision}, ${zloty(estimateTotal(e))}`);
        return next;
      });
    },
    async completeEstimate(user: User, raw: unknown): Promise<Estimate> {
      requirePermission(user, 'estimate:write');
      const { id } = parse(estimateRefInput, raw);
      return store.transaction(async (tx) => {
        const { e, bike } = await estimateFor(user, id, tx);
        mustBe(e, 'ACCEPTED');
        const next = await change(tx, e, { status: 'COMPLETED', completedAt: now().toISOString() });
        if (e.serviceOrderId) await tx.update('orders', e.serviceOrderId, { status: 'CLOSED' });
        const stamped = earnsStamp((await settings(tx)).loyalty, e);
        if (stamped) await stamp(tx, bike, `Naprawa ${e.number}`, e.id);
        await notify(tx, { customerId: bike.customerId, bicycleId: bike.id, view: 'estimates', title: 'Rower jest gotowy do odbioru', body: `Zakończyliśmy naprawę ${label(bike)} według kosztorysu ${e.number}.${stamped ? ' Na karcie lojalnościowej przybyła pieczątka.' : ''}` }, { outside: true });
        await audit(tx, user, 'estimate.complete', 'estimates', e.id, e.number);
        return next;
      });
    },

    /* ---- Gwarancja ---- */

    async getWarranties(user: User, bicycleId: string): Promise<WarrantyView[]> { await bicycleFor(user, bicycleId); return warranties(bicycleId); },
    async addWarranty(user: User, raw: unknown): Promise<WarrantyView> {
      requirePermission(user, 'shop:manage');
      const { inspections, ...w } = parse(addWarrantyInput, raw);
      return store.transaction(async (tx) => {
        const bike = await bicycleFor(user, w.bicycleId, tx);
        const row = { id: newId(), ...w, createdAt: now().toISOString() };
        await tx.insert('warranties', row);
        const plan = inspections.map((i): WarrantyInspection => ({ id: newId(), warrantyId: row.id, bicycleId: bike.id, ...i, doneAt: null, doneMileage: null, note: null, technicianName: null }));
        for (const i of plan) await tx.insert('inspections', i);
        await notify(tx, { customerId: bike.customerId, bicycleId: bike.id, view: 'passport', title: 'Dodano gwarancję', body: `${w.title}, ${label(bike)}. Ważna do ${plDate(w.endsAt)}.` });
        await audit(tx, user, 'warranty.create', 'warranties', row.id, `${w.title}, przeglądy: ${plan.length}`);
        return { ...row, inspections: plan };
      });
    },
    async completeInspection(user: User, raw: unknown): Promise<WarrantyInspection> {
      requirePermission(user, 'shop:manage');
      const { id, ...done } = parse(completeInspectionInput, raw);
      return store.transaction(async (tx) => {
        const i = await tx.get('inspections', id);
        if (!i) throw new ServiceError('NOT_FOUND', 'Nie znaleziono przeglądu.');
        const bike = await bicycleFor(user, i.bicycleId, tx);
        if (i.doneAt) throw new ServiceError('CONFLICT', 'Ten przegląd jest już zapisany.');
        if (done.doneAt > today()) throw invalid('doneAt', 'Data nie może być z przyszłości');
        const patch = { ...done, technicianName: user.name };
        await tx.update('inspections', id, patch);
        if (done.doneMileage > bike.mileage) await tx.update('bicycles', bike.id, { mileage: done.doneMileage });
        await notify(tx, { customerId: bike.customerId, bicycleId: bike.id, view: 'passport', title: 'Przegląd gwarancyjny zapisany', body: `${i.name}, ${label(bike)}. ${done.note}` });
        await audit(tx, user, 'inspection.complete', 'inspections', id, `${done.doneAt}, ${done.doneMileage} km`);
        return { ...i, ...patch };
      });
    },

    /* ---- Karta lojalnościowa ---- */

    async getLoyaltyCard(user: User, bicycleId: string): Promise<LoyaltyCard> {
      const { customerId } = await bicycleFor(user, bicycleId);
      const [customer, events, { loyalty }] = await Promise.all([store.get('customers', customerId), store.find('loyaltyEvents', { customerId }), settings()]);
      return { customerName: customer?.name ?? '', rules: loyalty, balance: events.reduce((s, e) => s + e.points, 0), events: events.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
    },
    async changeLoyalty(user: User, raw: unknown): Promise<LoyaltyCard> {
      requirePermission(user, 'shop:manage');
      const input = parse(loyaltyInput, raw);
      await store.transaction(async (tx) => {
        const bike = await bicycleFor(user, input.bicycleId, tx);
        const { loyalty } = await settings(tx);
        if (!loyalty.enabled) throw new ServiceError('INVALID', 'Karta lojalnościowa jest wyłączona w ustawieniach.');
        const redeem = input.action === 'REDEEM';
        if (redeem) {
          if (!loyalty.reward) throw new ServiceError('INVALID', 'Najpierw wpisz nagrodę w ustawieniach serwisu.');
          const balance = (await tx.find('loyaltyEvents', { customerId: bike.customerId })).reduce((s, e) => s + e.points, 0);
          if (balance < loyalty.stampsRequired) throw new ServiceError('INVALID', 'Klient nie ma jeszcze pełnej karty.');
        } else if (input.note.length < 3) throw invalid('note', 'Napisz, za co jest pieczątka');
        const e = { id: newId(), customerId: bike.customerId, points: redeem ? -loyalty.stampsRequired : 1, note: redeem ? `Odebrano nagrodę: ${loyalty.reward}` : input.note, sourceId: null, createdAt: now().toISOString() };
        await tx.insert('loyaltyEvents', e);
        await notify(tx, { customerId: bike.customerId, bicycleId: null, view: 'loyalty', title: redeem ? 'Nagroda odebrana' : 'Nowa pieczątka na karcie', body: e.note });
        await audit(tx, user, redeem ? 'loyalty.redeem' : 'loyalty.stamp', 'loyaltyEvents', e.id, e.note);
      });
      return this.getLoyaltyCard(user, input.bicycleId);
    },

    /* ---- Powiadomienia ---- */

    async listNotifications(user: User): Promise<Notification[]> {
      requirePermission(user, 'bike:read');
      const customerId = user.role === 'client' ? user.customerId! : null;
      if (customerId) await remindInspections(customerId);
      return (await store.find('notifications', { customerId })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100);
    },
    async markNotificationsRead(user: User): Promise<Notification[]> {
      requirePermission(user, 'bike:read');
      const readAt = now().toISOString();
      for (const n of await store.find('notifications', { customerId: user.role === 'client' ? user.customerId : null, readAt: null })) await store.update('notifications', n.id, { readAt });
      return this.listNotifications(user);
    },
    async sendMessage(user: User, raw: unknown): Promise<{ ok: true }> {
      requirePermission(user, 'shop:manage');
      const input = parse(messageInput, raw);
      return store.transaction(async (tx) => {
        const bike = await bicycleFor(user, input.bicycleId, tx);
        await notify(tx, { customerId: bike.customerId, bicycleId: bike.id, view: 'bike', title: input.title, body: input.body }, { outside: true });
        await audit(tx, user, 'message.send', 'bicycles', bike.id, input.title);
        return { ok: true };
      });
    },

    getChannels(user: User): Channels { requirePermission(user, 'shop:manage'); return channels; },
    /** Telefon i e-mail klienta. Puste pole wyłącza wysyłkę w tym kanale. */
    async saveContact(user: User, raw: unknown): Promise<{ ok: true }> {
      requirePermission(user, 'shop:manage');
      const { bicycleId, ...contact } = parse(contactInput, raw);
      return store.transaction(async (tx) => {
        const { customerId } = await bicycleFor(user, bicycleId, tx);
        await tx.update('customers', customerId, contact);
        await audit(tx, user, 'contact.save', 'customers', customerId, `Telefon: ${contact.phone ? 'podany' : 'brak'}, e-mail: ${contact.email ? 'podany' : 'brak'}`);
        return { ok: true };
      });
    },
    /** Ostatnie SMS-y i e-maile klienta wraz z wynikiem wysyłki. */
    async listDeliveries(user: User, bicycleId: string): Promise<DeliveryView[]> {
      requirePermission(user, 'shop:manage');
      const { customerId } = await bicycleFor(user, bicycleId);
      const rows = (await store.find('deliveries', { customerId })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20);
      return Promise.all(rows.map(async (d) => ({ ...d, title: (await store.get('notifications', d.notificationId))!.title })));
    },
    /** Zadanie serwera: przypomnienia mają wyjść także do klientów, którzy nie otwierają aplikacji. */
    async remindAllInspections(): Promise<void> { for (const c of await store.find('customers', {})) await remindInspections(c.id); },

    /* ---- Paszport ---- */

    /** Zwraca wyłącznie dane, które wolno pokazać kupującemu. PDF nie ma dostępu do niczego więcej. */
    async getPassport(user: User, bicycleId: string): Promise<Passport> {
      const bike = await bicycleFor(user, bicycleId);
      const [book, cover, info, customer] = await Promise.all([passportSource(bicycleId), warranties(bicycleId), this.getPublicInfo(), store.get('customers', bike.customerId)]);
      const clean = (t: string) => scrubPersonal(t, customer?.name ?? '');
      const { id: _i, customerId: _c, number: _n, model3DId: _m, ...bicycle } = bike;
      return {
        bicycle,
        components: book.components.filter((c) => c.status !== 'UNKNOWN' || c.manufacturer || c.model).map((c) => ({ componentId: c.componentRegistryId, status: c.status, manufacturer: c.manufacturer, model: c.model, installationDate: c.installationDate })),
        entries: book.entries.map((e) => ({ date: e.serviceDate, componentId: e.componentId, serviceType: e.serviceType, description: clean(e.description), mileage: e.mileage, statusAfter: e.statusAfter, replacedParts: e.replacedParts })),
        recommendations: book.recommendations.map((r) => ({ componentId: r.componentId, recommendation: clean(r.recommendation), dueDate: r.dueDate })),
        warranties: cover.map((w) => ({
          title: clean(w.title), provider: w.provider, startsAt: w.startsAt, endsAt: w.endsAt, terms: w.terms && clean(w.terms),
          inspections: w.inspections.map((i) => ({ name: clean(i.name), dueDate: i.dueDate, dueMileage: i.dueMileage, doneAt: i.doneAt, doneMileage: i.doneMileage, note: i.note && clean(i.note) })),
        })),
        shopName: info.name, generatedAt: now().toISOString(),
      };
    },

    /* ---- Części, rowery i dostęp ---- */

    /** Zmienia dane części albo dodaje część, której rower jeszcze nie ma. Status nadal wynika z historii. */
    async saveComponent(user: User, raw: unknown): Promise<BicycleComponent> {
      requirePermission(user, 'component:edit');
      const { bicycleId, componentId, ...facts } = parse(saveComponentInput, raw);
      if (!getRegistryEntry(componentId)) throw new ServiceError('NOT_FOUND', 'Nie ma takiej części w rejestrze.');
      if (facts.installationDate && facts.installationDate > today()) throw invalid('installationDate', 'Data nie może być z przyszłości');
      return store.transaction(async (tx) => {
        await bicycleFor(user, bicycleId, tx);
        const [row] = await tx.find('components', { bicycleId, componentRegistryId: componentId });
        const next: BicycleComponent = row ? { ...row, ...facts } : { id: newId(), bicycleId, componentRegistryId: componentId, status: 'UNKNOWN', ...facts };
        if (row) await tx.update('components', row.id, facts); else await tx.insert('components', next);
        const { id: _id, status: _s, bicycleId: _b, componentRegistryId: _r, ...before } = row ?? next;
        await audit(tx, user, row ? 'component.update' : 'component.add', 'components', next.id, `${requireRegistryEntry(componentId).displayName}: ${row ? `${JSON.stringify(before)} -> ` : ''}${JSON.stringify(facts)}`);
        return next;
      });
    },
    async listCustomers(user: User): Promise<CustomerRow[]> {
      requirePermission(user, 'shop:manage');
      const [customers, bikes] = await Promise.all([store.find('customers', {}), store.find('bicycles', {})]);
      return customers.sort((a, b) => a.name.localeCompare(b.name, 'pl')).map((c) => ({ ...c, bikes: bikes.filter((b) => b.customerId === c.id).map((b) => ({ id: b.id, label: label(b), number: b.number })) }));
    },
    /** Nowy rower dostaje numer. Nowy klient dostaje też hasło, pokazane tylko raz. */
    async createBicycle(user: User, raw: unknown): Promise<Access> {
      requirePermission(user, 'shop:manage');
      const { customerId, customerName, customerPhone, customerEmail, optionalParts, ...facts } = parse(createBicycleInput, raw);
      const password = customerId ? null : newPassword();
      const passwordHash = password && (await hashPassword(password, passwordIterations));
      return store.transaction(async (tx) => {
        const existing = customerId ? await tx.get('customers', customerId) : null;
        if (customerId && !existing) throw invalid('customerId', 'Nie znaleziono klienta');
        const customer = existing ?? { id: newId(), name: customerName, phone: customerPhone, email: customerEmail };
        const at = now().toISOString();
        if (!existing) {
          const account: User = { id: newId(), name: customer.name, role: 'client', customerId: customer.id };
          await tx.insert('customers', customer);
          await tx.insert('users', account);
          await tx.insert('credentials', { id: account.id, login: null, passwordHash: passwordHash!, changedAt: at });
        }
        let number = newBikeNumber();
        while ((await tx.find('bicycles', { number })).length) number = newBikeNumber();
        const bike: Bicycle = { id: newId(), customerId: customer.id, number, model3DId: facts.type, ...facts };
        await tx.insert('bicycles', bike);
        for (const r of COMPONENT_REGISTRY) if (isStandardPart(r, facts.type) || optionalParts.includes(r.componentId))
          await tx.insert('components', { id: newId(), bicycleId: bike.id, componentRegistryId: r.componentId, manufacturer: null, model: null, catalogNumber: null, serialNumber: null, installationDate: null, mileageAtInstallation: null, status: 'UNKNOWN', specifications: {} });
        await audit(tx, user, 'bicycle.create', 'bicycles', bike.id, `${label(bike)}, ${number}`);
        return { bicycleId: bike.id, number, password, customerName: customer.name };
      });
    },
    /** Nowe hasło klienta. Poprzednie i wszystkie otwarte sesje przestają działać. */
    async issueAccess(user: User, raw: unknown): Promise<Access> {
      requirePermission(user, 'shop:manage');
      const { id } = parse(estimateRefInput, raw);
      const password = newPassword();
      const passwordHash = await hashPassword(password, passwordIterations);
      return store.transaction(async (tx) => {
        const bike = await bicycleFor(user, id, tx);
        const customer = (await tx.get('customers', bike.customerId))!;
        const at = now().toISOString();
        let [account] = await tx.find('users', { customerId: customer.id, role: 'client' });
        if (!account) { account = { id: newId(), name: customer.name, role: 'client', customerId: customer.id }; await tx.insert('users', account); }
        if (await tx.get('credentials', account.id)) await tx.update('credentials', account.id, { passwordHash, changedAt: at });
        else await tx.insert('credentials', { id: account.id, login: null, passwordHash, changedAt: at });
        await revokeSessions(tx, account.id, at);
        await audit(tx, user, 'access.issue', 'users', account.id, `Nowe hasło, numer ${bike.number}`);
        return { bicycleId: bike.id, number: bike.number, password, customerName: customer.name };
      });
    },
  };
}
