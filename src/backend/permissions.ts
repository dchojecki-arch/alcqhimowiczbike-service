import type { Bicycle, Permission, Role, User } from '../domain/entities';

/** Jedyna tabela uprawnień. Interfejs dostaje z niej gotową listę i nie sprawdza roli samodzielnie. */
const GRANTS: Record<Role, readonly Permission[]> = {
  client: ['bike:read', 'issue:create', 'estimate:decide', 'booking:request', 'passport:order', 'model:order'],
  technician: ['bike:read', 'issue:create', 'entry:create', 'entry:correct', 'status:update', 'photo:upload', 'recommendation:manage', 'estimate:write', 'component:edit', 'shop:manage', 'workshop:manage'],
};

export const permissionsFor = (role: Role): Permission[] => [...GRANTS[role]];
export const hasPermission = (user: User, permission: Permission) => GRANTS[user.role].includes(permission);

/** Klient widzi wyłącznie własne rowery. */
export const canAccessBicycle = (user: User, bicycle: Bicycle) =>
  user.role === 'technician' || (user.customerId !== null && user.customerId === bicycle.customerId);
