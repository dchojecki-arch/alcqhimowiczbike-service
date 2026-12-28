import { z } from 'zod';
import {
  bicycleComponentSchema, bicycleModelSchema, bicycleOverviewSchema, componentDetailsSchema, componentSummarySchema, historyItemSchema, issueSchema, photoSchema,
  recommendationSchema, serviceBookSchema, serviceHistorySchema, serviceOrderSchema, sessionSchema, type User,
} from '../domain/entities';
import {
  accessSchema, channelsSchema, deliveryViewSchema, customerRowSchema, estimateSchema, inspectionSchema, loyaltyCardSchema, notificationSchema, passportSchema, shopSettingsSchema, warrantyViewSchema,
} from '../domain/shop';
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
  getSettings: { method: 'GET', path: '/settings', response: shopSettingsSchema, run: (s, u) => s.getSettings(u) },
  saveSettings: { method: 'POST', path: '/settings', response: shopSettingsSchema, run: (s, u, _p, b) => s.saveSettings(u, b) },
  listEstimates: { method: 'GET', path: '/bicycles/:bicycleId/estimates', response: z.array(estimateSchema), run: (s, u, p) => s.listEstimates(u, p.bicycleId!) },
  saveEstimate: { method: 'POST', path: '/estimates', response: estimateSchema, run: (s, u, _p, b) => s.saveEstimate(u, b) },
  sendEstimate: { method: 'POST', path: '/estimates/send', response: estimateSchema, run: (s, u, _p, b) => s.sendEstimate(u, b) },
  withdrawEstimate: { method: 'POST', path: '/estimates/withdraw', response: estimateSchema, run: (s, u, _p, b) => s.withdrawEstimate(u, b) },
  decideEstimate: { method: 'POST', path: '/estimates/decide', response: estimateSchema, run: (s, u, _p, b) => s.decideEstimate(u, b) },
  completeEstimate: { method: 'POST', path: '/estimates/complete', response: estimateSchema, run: (s, u, _p, b) => s.completeEstimate(u, b) },
  getPassport: { method: 'GET', path: '/bicycles/:bicycleId/passport', response: passportSchema, run: (s, u, p) => s.getPassport(u, p.bicycleId!) },
  getWarranties: { method: 'GET', path: '/bicycles/:bicycleId/warranties', response: z.array(warrantyViewSchema), run: (s, u, p) => s.getWarranties(u, p.bicycleId!) },
  addWarranty: { method: 'POST', path: '/warranties', response: warrantyViewSchema, run: (s, u, _p, b) => s.addWarranty(u, b) },
  completeInspection: { method: 'POST', path: '/warranties/inspections', response: inspectionSchema, run: (s, u, _p, b) => s.completeInspection(u, b) },
  getLoyaltyCard: { method: 'GET', path: '/bicycles/:bicycleId/loyalty', response: loyaltyCardSchema, run: (s, u, p) => s.getLoyaltyCard(u, p.bicycleId!) },
  changeLoyalty: { method: 'POST', path: '/loyalty', response: loyaltyCardSchema, run: (s, u, _p, b) => s.changeLoyalty(u, b) },
  listNotifications: { method: 'GET', path: '/notifications', response: z.array(notificationSchema), run: (s, u) => s.listNotifications(u) },
  markNotificationsRead: { method: 'POST', path: '/notifications/read', response: z.array(notificationSchema), run: (s, u) => s.markNotificationsRead(u) },
  sendMessage: { method: 'POST', path: '/messages', response: z.object({ ok: z.literal(true) }), run: (s, u, _p, b) => s.sendMessage(u, b) },
  getChannels: { method: 'GET', path: '/channels', response: channelsSchema, run: async (s, u) => s.getChannels(u) },
  saveContact: { method: 'POST', path: '/customers/contact', response: z.object({ ok: z.literal(true) }), run: (s, u, _p, b) => s.saveContact(u, b) },
  listDeliveries: { method: 'GET', path: '/bicycles/:bicycleId/deliveries', response: z.array(deliveryViewSchema), run: (s, u, p) => s.listDeliveries(u, p.bicycleId!) },
  saveComponent: { method: 'POST', path: '/components', response: bicycleComponentSchema, run: (s, u, _p, b) => s.saveComponent(u, b) },
  listCustomers: { method: 'GET', path: '/customers', response: z.array(customerRowSchema), run: (s, u) => s.listCustomers(u) },
  createBicycle: { method: 'POST', path: '/bicycles', response: accessSchema, run: (s, u, _p, b) => s.createBicycle(u, b) },
  issueAccess: { method: 'POST', path: '/access', response: accessSchema, run: (s, u, _p, b) => s.issueAccess(u, b) },
} satisfies Record<string, Route>;
export type RouteName = keyof typeof ROUTES;
