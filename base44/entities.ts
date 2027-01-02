/** Schematy encji Base44. Powstają z tej samej listy kolumn co tabele Postgresa. */
import { COLUMNS, type Kind } from '../src/backend/columns';
import type { TableName } from '../src/backend/store';

export const ENTITY: Record<TableName, string> = {
  users: 'Account', customers: 'Customer', bicycles: 'Bicycle', components: 'BikePart', orders: 'ServiceOrder', history: 'ServiceEntry', photos: 'Photo', recommendations: 'Recommendation', issues: 'Issue',
  audit: 'AuditLog', estimates: 'Estimate', warranties: 'Warranty', inspections: 'Inspection', loyaltyEvents: 'LoyaltyEvent', notifications: 'Notification', deliveries: 'Delivery', settings: 'ShopSettings',
  appointments: 'Appointment', serviceCards: 'ServiceCard', dayMarks: 'DayMark', visits: 'AppVisit', passports: 'PassportOrder', models: 'ModelOrder', credentials: 'Credential', sessions: 'LoginSession', loginAttempts: 'LoginAttempt',
};
/** Pole `id` nadaje Base44, więc własny identyfikator trzymamy w `key`. */
export const field = (column: string) => (column === 'id' ? 'key' : column);

const TYPES: Record<Kind, object> = {
  text: { type: 'string' }, int: { type: 'number' }, date: { type: 'string' }, time: { type: 'string' },
  // Klucze specyfikacji wpisuje serwisant, a kropka lub znak $ w nazwie pola psuje zapis w bazie. Tekst JSON jest bezpieczny.
  json: { type: 'string', description: 'JSON' },
};
const adminOnly = { user_condition: { role: 'admin' } };
/** Danych nie czyta ani nie zmienia żadna przeglądarka klienta. Robi to tylko serwer aplikacji, po sprawdzeniu uprawnień. */
const schema = (name: string, properties: Record<string, object>) => ({ name, type: 'object', properties, required: ['key'], rls: { create: adminOnly, read: adminOnly, update: adminOnly, delete: adminOnly } });

export function entitySchemas() {
  const text = TYPES.text;
  return [
    ...(Object.keys(ENTITY) as TableName[]).map((t) => schema(ENTITY[t], Object.fromEntries(Object.entries(COLUMNS[t] as Record<string, Kind>).map(([c, kind]) => [field(c), TYPES[kind]])))),
    schema('PhotoFile', { key: text, image: text, thumbnail: text }),
    schema('ModelFile', { key: text, file: text }),
    schema('WriteLock', { key: text, token: text, expiresAt: { type: 'number' }, journal: text }),
  ];
}
