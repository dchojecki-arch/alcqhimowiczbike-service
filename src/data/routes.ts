import { z } from 'zod';
import {
  bicycleComponentSchema, bicycleModelSchema, bicycleOverviewSchema, componentDetailsSchema, componentSummarySchema, historyItemSchema, issueSchema, photoSchema,
  recommendationSchema, serviceBookSchema, serviceHistorySchema, serviceOrderSchema, sessionSchema, type User,
} from '../domain/entities';
import type { BikeService } from '../backend/bikeService';

/** Wspólny kontrakt klienta i serwera: metoda, ścieżka, schemat odpowiedzi, wywołanie reguł. */
export interface Route { method: 'GET' | 'POST'; path: string; response: z.ZodType; run(service: BikeService, user: User, params: Record<string, string>, body: unknown): Promise<unknown> }

export const ROUTES = {
  getSession: { method: 'GET', path: '/session', response: sessionSchema, run: async (s, u) => s.getSession(u) },
  listBicycles: { method: 'GET', path: '/bicycles', response: z.array(bicycleOverviewSchema), run: (s, u) => s.listBicycles(u) },
  getBicycleModel: { method: 'GET', path: '/bicycles/:bicycleId/model', response: bicycleModelSchema, run: (s, u, p) => s.getBicycleModel(u, p.bicycleId!) },
  getBicycleComponents: { method: 'GET', path: '/bicycles/:bicycleId/components', response: z.array(componentSummarySchema), run: (s, u, p) => s.getBicycleComponents(u, p.bicycleId!) },
  getComponentDetails: { method: 'GET', path: '/bicycles/:bicycleId/components/:componentId', response: componentDetailsSchema, run: (s, u, p) => s.getComponentDetails(u, p.bicycleId!, p.componentId!) },
  getComponentHistory: { method: 'GET', path: '/bicycles/:bicycleId/components/:componentId/history', response: z.array(historyItemSchema), run: (s, u, p) => s.getComponentHistory(u, p.bicycleId!, p.componentId!) },
  getComponentPhotos: { method: 'GET', path: '/bicycles/:bicycleId/components/:componentId/photos', response: z.array(photoSchema), run: (s, u, p) => s.getComponentPhotos(u, p.bicycleId!, p.componentId!) },
  getComponentRecommendations: { method: 'GET', path: '/bicycles/:bicycleId/components/:componentId/recommendations', response: z.array(recommendationSchema), run: (s, u, p) => s.getComponentRecommendations(u, p.bicycleId!, p.componentId!) },
  getBicycleRecommendations: { method: 'GET', path: '/bicycles/:bicycleId/recommendations', response: z.array(recommendationSchema), run: (s, u, p) => s.getComponentRecommendations(u, p.bicycleId!, null) },
  listServiceOrders: { method: 'GET', path: '/bicycles/:bicycleId/orders', response: z.array(serviceOrderSchema), run: (s, u, p) => s.listServiceOrders(u, p.bicycleId!) },
  getServiceBook: { method: 'GET', path: '/bicycles/:bicycleId/service-book', response: serviceBookSchema, run: (s, u, p) => s.getServiceBook(u, p.bicycleId!) },
  updateComponentStatus: { method: 'POST', path: '/component-status', response: bicycleComponentSchema, run: (s, u, _p, b) => s.updateComponentStatus(u, b) },
  createComponentServiceEntry: { method: 'POST', path: '/service-entries', response: serviceHistorySchema, run: (s, u, _p, b) => s.createComponentServiceEntry(u, b) },
  correctServiceEntry: { method: 'POST', path: '/service-entries/corrections', response: serviceHistorySchema, run: (s, u, _p, b) => s.correctServiceEntry(u, b) },
  uploadComponentPhoto: { method: 'POST', path: '/photos', response: photoSchema, run: (s, u, _p, b) => s.uploadComponentPhoto(u, b) },
  reportIssue: { method: 'POST', path: '/issues', response: issueSchema, run: (s, u, _p, b) => s.reportIssue(u, b) },
} satisfies Record<string, Route>;
export type RouteName = keyof typeof ROUTES;
