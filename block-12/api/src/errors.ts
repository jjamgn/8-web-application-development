import { DomainError } from '../../contracts/index.js';

export function asDomainError(error: unknown): DomainError {
  if (error instanceof DomainError) return error;
  if (typeof error === 'object' && error !== null && 'type' in error) {
    if (error.type === 'entity.too.large') return new DomainError('REQUEST_TOO_LARGE');
    if (error.type === 'entity.parse.failed' || error.type === 'request.aborted') {
      return new DomainError('INVALID_REQUEST');
    }
  }
  return new DomainError('INTERNAL_ERROR');
}
