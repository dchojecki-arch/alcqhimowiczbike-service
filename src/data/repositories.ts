import type { z } from 'zod';
import { ServiceError, type ServiceErrorCode } from '../backend/errors';
import type { BikeService } from '../backend/bikeService';
import type { User } from '../domain/entities';
import type { BikeRepository } from './repository';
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
  };
}

function check<N extends RouteName>(name: N, data: unknown) {
  const r = (ROUTES[name].response as z.ZodType).safeParse(data);
  if (!r.success) throw new ServiceError('UNAVAILABLE', 'Serwer zwrócił dane w nieznanym formacie.');
  return r.data as z.infer<(typeof ROUTES)[N]['response']>;
}

export function createHttpRepository(baseUrl = '/api', fetchImpl: typeof fetch = (...a) => fetch(...a)): BikeRepository {
  return fromCall(async (name, params = {}, body) => {
    const r: Route = ROUTES[name];
    const url = baseUrl + r.path.replace(/:(\w+)/g, (_, k: string) => encodeURIComponent(params[k] ?? ''));
    let res: Response;
    try {
      res = await fetchImpl(url, { method: r.method, credentials: 'same-origin', ...(r.method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    } catch { throw new ServiceError('UNAVAILABLE', 'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.'); }
    const json = await res.json().catch(() => null) as { error?: { code: ServiceErrorCode; message: string; fields?: Record<string, string> } } | null;
    if (!res.ok) throw new ServiceError(json?.error?.code ?? 'UNAVAILABLE', json?.error?.message ?? `Serwer odpowiedział błędem ${res.status}.`, json?.error?.fields);
    return check(name, json);
  });
}

/** Tryb demonstracyjny: te same reguły i uprawnienia co na serwerze, ale w pamięci przeglądarki. */
export function createLocalRepository(service: BikeService, user: User, latencyMs = 0): BikeRepository {
  return fromCall(async (name, params = {}, body) => {
    if (latencyMs) await new Promise((r) => setTimeout(r, latencyMs));
    const route: Route = ROUTES[name];
    return check(name, structuredClone(await route.run(service, user, params, body)));
  });
}
