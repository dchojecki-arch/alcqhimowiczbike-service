export type ServiceErrorCode = 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'INVALID' | 'CONFLICT' | 'UNAVAILABLE';

export const HTTP_STATUS: Record<ServiceErrorCode, number> = { UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, INVALID: 422, CONFLICT: 409, UNAVAILABLE: 503 };

export class ServiceError extends Error {
  constructor(readonly code: ServiceErrorCode, message: string, readonly fields: Record<string, string> = {}) {
    super(message);
    this.name = 'ServiceError';
  }
}
