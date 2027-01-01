import { z } from 'zod';
import {
  bicycleComponentSchema, bicycleModelSchema, bicycleSchema, bicycleOverviewSchema, componentDetailsSchema, componentSummarySchema, historyItemSchema, issueSchema, photoSchema,
  recommendationSchema, serviceBookSchema, serviceHistorySchema, serviceOrderSchema, sessionSchema, type User,
} from '../domain/entities';
import {
  accessSchema, channelsSchema, deliveryViewSchema, customerDetailsSchema, customerRowSchema, estimateSchema, inspectionSchema, loyaltyCardSchema, notificationSchema, passportSchema, shopSettingsSchema, staffAccessSchema, staffSchema, warrantyViewSchema,
} from '../domain/shop';
import { statsSchema } from '../domain/stats';
import { appointmentSchema, appointmentViewSchema, bookingDaySchema, dayMarkSchema, intakeSchema, repairStateSchema, serviceCardSchema, serviceCardViewSchema } from '../domain/workshop';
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
  saveCustomer: { method: 'POST', path: '/customers', response: z.object({ ok: z.literal(true) }), run: (s, u, _p, b) => s.saveCustomer(u, b) },
  getCustomer: { method: 'GET', path: '/customers/:customerId', response: customerDetailsSchema, run: (s, u, p) => s.getCustomer(u, p.customerId!) },
  updateBicycle: { method: 'POST', path: '/bicycles/update', response: bicycleSchema, run: (s, u, _p, b) => s.updateBicycle(u, b) },
  listBookingDays: { method: 'GET', path: '/booking-days', response: z.array(bookingDaySchema), run: (s, u) => s.listBookingDays(u) },
  listAppointments: { method: 'GET', path: '/appointments/:from/:to', response: z.array(appointmentViewSchema), run: (s, u, p) => s.listAppointments(u, p) },
  listDayMarks: { method: 'GET', path: '/day-marks/:from/:to', response: z.array(dayMarkSchema), run: (s, u, p) => s.listDayMarks(u, p) },
  saveDayMark: { method: 'POST', path: '/day-marks', response: dayMarkSchema, run: (s, u, _p, b) => s.saveDayMark(u, b) },
  removeDayMark: { method: 'POST', path: '/day-marks/remove', response: dayMarkSchema, run: (s, u, _p, b) => s.removeDayMark(u, b) },
  saveAppointment: { method: 'POST', path: '/appointments', response: appointmentSchema, run: (s, u, _p, b) => s.saveAppointment(u, b) },
  saveVisitPlan: { method: 'POST', path: '/appointments/plan', response: appointmentViewSchema, run: (s, u, _p, b) => s.saveVisitPlan(u, b) },
  cancelAppointment: { method: 'POST', path: '/appointments/cancel', response: appointmentSchema, run: (s, u, _p, b) => s.cancelAppointment(u, b) },
  listServiceCards: { method: 'GET', path: '/service-cards', response: z.array(serviceCardViewSchema), run: (s, u) => s.listServiceCards(u) },
  listRepairs: { method: 'GET', path: '/repairs', response: z.array(repairStateSchema), run: (s, u) => s.listRepairs(u) },
  getIntake: { method: 'GET', path: '/bicycles/:bicycleId/intake', response: intakeSchema, run: (s, u, p) => s.getIntake(u, p.bicycleId!) },
  receiveBicycle: { method: 'POST', path: '/service-cards', response: serviceCardSchema, run: (s, u, _p, b) => s.receiveBicycle(u, b) },
  saveServiceCard: { method: 'POST', path: '/service-cards/update', response: serviceCardSchema, run: (s, u, _p, b) => s.saveServiceCard(u, b) },
  setCardTask: { method: 'POST', path: '/service-cards/tasks', response: serviceCardSchema, run: (s, u, _p, b) => s.setCardTask(u, b) },
  setCardStatus: { method: 'POST', path: '/service-cards/status', response: serviceCardSchema, run: (s, u, _p, b) => s.setCardStatus(u, b) },
  listDeliveries: { method: 'GET', path: '/bicycles/:bicycleId/deliveries', response: z.array(deliveryViewSchema), run: (s, u, p) => s.listDeliveries(u, p.bicycleId!) },
  saveComponent: { method: 'POST', path: '/components', response: bicycleComponentSchema, run: (s, u, _p, b) => s.saveComponent(u, b) },
  listCustomers: { method: 'GET', path: '/customers', response: z.array(customerRowSchema), run: (s, u) => s.listCustomers(u) },
  createBicycle: { method: 'POST', path: '/bicycles', response: accessSchema, run: (s, u, _p, b) => s.createBicycle(u, b) },
  issueAccess: { method: 'POST', path: '/access', response: accessSchema, run: (s, u, _p, b) => s.issueAccess(u, b) },
  listStaff: { method: 'GET', path: '/staff', response: z.array(staffSchema), run: (s, u) => s.listStaff(u) },
  saveStaff: { method: 'POST', path: '/staff', response: staffAccessSchema, run: (s, u, _p, b) => s.saveStaff(u, b) },
  getStats: { method: 'GET', path: '/stats', response: statsSchema, run: (s, u) => s.getStats(u) },
  recordVisit: { method: 'POST', path: '/visits', response: z.object({ ok: z.literal(true) }), run: (s, u) => s.recordVisit(u) },
} satisfies Record<string, Route>;
export type RouteName = keyof typeof ROUTES;
