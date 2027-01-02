import type { TableName, Tables } from './store';

export type Kind = 'text' | 'int' | 'date' | 'time' | 'json';
type Columns<T> = { [K in keyof T]-?: Kind };
/** Jawna lista kolumn dla Postgresa i Base44. Nazwy nigdy nie pochodzą z danych wejściowych. */
export const COLUMNS: { [T in TableName]: Columns<Tables[T]> } = {
  users: { id: 'text', name: 'text', role: 'text', customerId: 'text' },
  customers: { id: 'text', number: 'text', name: 'text', phone: 'text', email: 'text' },
  bicycles: { id: 'text', customerId: 'text', number: 'text', brand: 'text', model: 'text', type: 'text', serialNumber: 'text', frameNumber: 'text', year: 'int', mileage: 'int', model3DId: 'text' },
  components: { id: 'text', bicycleId: 'text', componentRegistryId: 'text', manufacturer: 'text', model: 'text', catalogNumber: 'text', serialNumber: 'text', installationDate: 'date', mileageAtInstallation: 'int', status: 'text', specifications: 'json' },
  orders: { id: 'text', bicycleId: 'text', number: 'text', title: 'text', openedAt: 'date', status: 'text' },
  history: {
    id: 'text', bicycleId: 'text', componentId: 'text', serviceOrderId: 'text', serviceDate: 'date', serviceType: 'text', description: 'text', mileage: 'int', statusAfter: 'text', cost: 'int', replacedParts: 'json',
    technicianId: 'text', technicianName: 'text', statusBefore: 'text', documentUrl: 'text', approvedAt: 'time', createdAt: 'time', revision: 'int', supersedesId: 'text', correctionReason: 'text',
  },
  photos: { id: 'text', bicycleId: 'text', componentId: 'text', serviceOrderId: 'text', historyEntryId: 'text', imageUrl: 'text', thumbnailUrl: 'text', category: 'text', description: 'text', createdAt: 'time', authorId: 'text', authorName: 'text' },
  recommendations: { id: 'text', bicycleId: 'text', componentId: 'text', recommendation: 'text', dueDate: 'date', dueMileage: 'int', priority: 'text', status: 'text', sourceEntryId: 'text', createdAt: 'time' },
  issues: { id: 'text', bicycleId: 'text', componentId: 'text', kind: 'text', description: 'text', status: 'text', reportedById: 'text', reportedByName: 'text', createdAt: 'time', resolvedByEntryId: 'text' },
  audit: { id: 'text', at: 'time', actorId: 'text', action: 'text', entity: 'text', entityId: 'text', detail: 'text' },
  estimates: {
    id: 'text', bicycleId: 'text', number: 'text', status: 'text', diagnosis: 'text', items: 'json', validUntil: 'date', revision: 'int', serviceOrderId: 'text', technicianId: 'text', technicianName: 'text',
    createdAt: 'time', sentAt: 'time', decidedAt: 'time', decisionNote: 'text', completedAt: 'time',
  },
  warranties: { id: 'text', bicycleId: 'text', title: 'text', provider: 'text', startsAt: 'date', endsAt: 'date', terms: 'text', createdAt: 'time' },
  inspections: { id: 'text', warrantyId: 'text', bicycleId: 'text', name: 'text', dueDate: 'date', dueMileage: 'int', doneAt: 'date', doneMileage: 'int', note: 'text', technicianName: 'text' },
  loyaltyEvents: { id: 'text', customerId: 'text', points: 'int', note: 'text', sourceId: 'text', createdAt: 'time' },
  notifications: { id: 'text', customerId: 'text', bicycleId: 'text', view: 'text', title: 'text', body: 'text', createdAt: 'time', readAt: 'time' },
  deliveries: { id: 'text', notificationId: 'text', customerId: 'text', channel: 'text', recipient: 'text', status: 'text', attempts: 'int', error: 'text', createdAt: 'time', updatedAt: 'time' },
  settings: { id: 'text', data: 'json' },
  appointments: { id: 'text', bicycleId: 'text', guest: 'json', service: 'text', note: 'text', day: 'date', hour: 'text', status: 'text', reason: 'text', createdById: 'text', createdAt: 'time', steps: 'json', estimateId: 'text', staffNote: 'text' },
  dayMarks: { id: 'text', kind: 'text', employee: 'text', fromDay: 'date', toDay: 'date', note: 'text', createdById: 'text', createdAt: 'time', removedAt: 'time' },
  visits: { id: 'text', userId: 'text', at: 'time' },
  passports: { id: 'text', bicycleId: 'text', status: 'text', price: 'int', requestedAt: 'time', paidAt: 'time' },
  models: { id: 'text', bicycleId: 'text', status: 'text', price: 'int', requestedAt: 'time', paidAt: 'time', modelUrl: 'text' },
  serviceCards: {
    id: 'text', bicycleId: 'text', number: 'text', appointmentId: 'text', serviceOrderId: 'text', status: 'text', receivedOn: 'date', promisedOn: 'date', mileage: 'int',
    request: 'text', accessories: 'text', note: 'text', tasks: 'json', technicianId: 'text', technicianName: 'text', createdAt: 'time', readyAt: 'time', releasedAt: 'time',
  },
  credentials: { id: 'text', login: 'text', passwordHash: 'text', changedAt: 'time' },
  sessions: { id: 'text', userId: 'text', expiresAt: 'time' },
  loginAttempts: { id: 'text', failures: 'int', lastAt: 'time' },
};
