import type { z } from 'zod';
import { ServiceError, type ServiceErrorCode } from '../backend/errors';
import type { BikeService } from '../backend/bikeService';
import type { User } from '../domain/entities';
import { shopInfoSchema } from '../domain/shop';
import type { AccountClient, BikeRepository } from './repository';
import { ROUTES, type Route, type RouteName } from './routes';

type Call = <N extends RouteName>(name: N, params?: Record<string, string>, body?: unknown) => Promise<z.infer<(typeof ROUTES)[N]['response']>>;

function fromCall(call: Call): BikeRepository {
  const c = (bicycleId: string, componentId: string) => ({ bicycleId, componentId });
  return {
    getSession: () => call('getSession'),
    listBicycles: () => call('listBicycles'),
    getBicycleModel: (bicycleId) => call('getBicycleModel', { bicycleId }),
    getBicycleComponents: (bicycleId) => call('getBicycleComponents', { bicycleId }),
    getComponentDetails: (b, id) => call('getComponentDetails', c(b, id)),
    getComponentHistory: (b, id) => call('getComponentHistory', c(b, id)),
    getComponentPhotos: (b, id) => call('getComponentPhotos', c(b, id)),
    getComponentRecommendations: (b, id) => (id ? call('getComponentRecommendations', c(b, id)) : call('getBicycleRecommendations', { bicycleId: b })),
    listServiceOrders: (bicycleId) => call('listServiceOrders', { bicycleId }),
    getServiceBook: (bicycleId) => call('getServiceBook', { bicycleId }),
    updateComponentStatus: (i) => call('updateComponentStatus', {}, i),
    createComponentServiceEntry: (i) => call('createComponentServiceEntry', {}, i),
    correctServiceEntry: (i) => call('correctServiceEntry', {}, i),
    uploadComponentPhoto: (i) => call('uploadComponentPhoto', {}, i),
    reportIssue: (i) => call('reportIssue', {}, i),
    getSettings: () => call('getSettings'),
    saveSettings: (i) => call('saveSettings', {}, i),
    listEstimates: (bicycleId) => call('listEstimates', { bicycleId }),
    saveEstimate: (i) => call('saveEstimate', {}, i),
    sendEstimate: (id) => call('sendEstimate', {}, { id }),
    withdrawEstimate: (id) => call('withdrawEstimate', {}, { id }),
    decideEstimate: (i) => call('decideEstimate', {}, i),
    completeEstimate: (id) => call('completeEstimate', {}, { id }),
    getPassport: (bicycleId) => call('getPassport', { bicycleId }),
    getPassportDocument: (bicycleId) => call('getPassportDocument', { bicycleId }),
    changePassportOrder: (i) => call('changePassportOrder', {}, i),
    getModelOffer: (bicycleId) => call('getModelOffer', { bicycleId }),
    changeModelOrder: (i) => call('changeModelOrder', {}, i),
    uploadModel: (i) => call('uploadModel', {}, i),
    getWarranties: (bicycleId) => call('getWarranties', { bicycleId }),
    addWarranty: (i) => call('addWarranty', {}, i),
    completeInspection: (i) => call('completeInspection', {}, i),
    getLoyaltyCard: (bicycleId) => call('getLoyaltyCard', { bicycleId }),
    changeLoyalty: (i) => call('changeLoyalty', {}, i),
    listNotifications: () => call('listNotifications'),
    markNotificationsRead: () => call('markNotificationsRead', {}, {}),
    sendMessage: (i) => call('sendMessage', {}, i),
    getChannels: () => call('getChannels'),
    saveCustomer: (i) => call('saveCustomer', {}, i),
    getCustomer: (customerId) => call('getCustomer', { customerId }),
    updateBicycle: (i) => call('updateBicycle', {}, i),
    listBookingDays: () => call('listBookingDays'),
    listAppointments: (from, to) => call('listAppointments', { from, to }),
    listDayMarks: (from, to) => call('listDayMarks', { from, to }),
    saveDayMark: (i) => call('saveDayMark', {}, i),
    removeDayMark: (id) => call('removeDayMark', {}, { id }),
    saveAppointment: (i) => call('saveAppointment', {}, i),
    saveVisitPlan: (i) => call('saveVisitPlan', {}, i),
    cancelAppointment: (i) => call('cancelAppointment', {}, i),
    listServiceCards: () => call('listServiceCards'),
    listRepairs: () => call('listRepairs'),
    getIntake: (bicycleId) => call('getIntake', { bicycleId }),
    receiveBicycle: (i) => call('receiveBicycle', {}, i),
    saveServiceCard: (i) => call('saveServiceCard', {}, i),
    setCardTask: (i) => call('setCardTask', {}, i),
    setCardStatus: (i) => call('setCardStatus', {}, i),
    listDeliveries: (bicycleId) => call('listDeliveries', { bicycleId }),
    saveComponent: (i) => call('saveComponent', {}, i),
    listCustomers: () => call('listCustomers'),
    createBicycle: (i) => call('createBicycle', {}, i),
    listStaff: () => call('listStaff'),
    saveStaff: (i) => call('saveStaff', {}, i),
    getStats: () => call('getStats'),
    recordVisit: () => call('recordVisit', {}, {}),
    issueAccess: (id) => call('issueAccess', {}, { id }),
  };
}

function check<N extends RouteName>(name: N, data: unknown) {
  const r = (ROUTES[name].response as z.ZodType).safeParse(data);
  if (!r.success) throw new ServiceError('UNAVAILABLE', 'Serwer zwrócił dane w nieznanym formacie.');
  return r.data as z.infer<(typeof ROUTES)[N]['response']>;
}

type Fetch = typeof fetch;
const browserFetch: Fetch = (...a) => fetch(...a);

export async function request(fetchImpl: Fetch, url: string, method: 'GET' | 'POST', body?: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchImpl(url, { method, credentials: 'same-origin', ...(method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) } : {}) });
  } catch { throw new ServiceError('UNAVAILABLE', 'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.'); }
  const json = await res.json().catch(() => null) as { error?: { code: ServiceErrorCode; message: string; fields?: Record<string, string> } } | null;
  if (!res.ok) throw new ServiceError(json?.error?.code ?? 'UNAVAILABLE', json?.error?.message ?? `Serwer odpowiedział błędem ${res.status}.`, json?.error?.fields);
  return json;
}

export function createHttpRepository(baseUrl = '/api', fetchImpl: Fetch = browserFetch): BikeRepository {
  return fromCall(async (name, params = {}, body) => {
    const r: Route = ROUTES[name];
    return check(name, await request(fetchImpl, baseUrl + r.path.replace(/:(\w+)/g, (_, k: string) => encodeURIComponent(params[k] ?? '')), r.method, body));
  });
}

/** Sesja jest w ciasteczku HttpOnly, więc kod strony nigdy nie widzi tokenu. */
export function createHttpAccount(baseUrl = '/api', fetchImpl: Fetch = browserFetch): AccountClient {
  const post = async (path: string, body: unknown) => { await request(fetchImpl, baseUrl + path, 'POST', body); };
  return {
    getShopInfo: async () => shopInfoSchema.parse(await request(fetchImpl, `${baseUrl}/shop`, 'GET')),
    login: (login, password) => post('/auth/login', { login, password }),
    logout: () => post('/auth/logout', {}),
    changePassword: (input) => post('/auth/password', input),
  };
}

/** Tryb demonstracyjny: te same reguły i uprawnienia co na serwerze, ale w pamięci przeglądarki. */
export function createLocalRepository(service: BikeService, user: User, latencyMs = 0): BikeRepository {
  return fromCall(async (name, params = {}, body) => {
    if (latencyMs) await new Promise((r) => setTimeout(r, latencyMs));
    const route: Route = ROUTES[name];
    return check(name, structuredClone(await route.run(service, user, params, body)));
  });
}
