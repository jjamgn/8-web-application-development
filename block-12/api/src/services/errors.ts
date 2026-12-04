import { DomainError as SharedDomainError, type ErrorCode } from '../../../contracts/index.js';

export type DomainCode = ErrorCode;
// Preserve A's convenience API while using B's canonical error class and registry.
export class DomainError extends SharedDomainError {
  constructor(readonly code: DomainCode) {
    super(code);
  }
  get retryable(): boolean { return this.toDto().retryable; }
  toJSON() { return this.toDto(); }
}
export async function databaseCall<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) { if (error instanceof DomainError) throw error; throw new DomainError('DATABASE_UNAVAILABLE'); }
}
