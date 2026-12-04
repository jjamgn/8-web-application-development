import { DomainError } from '../services/errors.js';
export class PipelineGate {
  private running = 0;
  private readonly waiting: { resolve: (release: () => void) => void; reject: (error: unknown) => void; signal?: AbortSignal; abort: () => void }[] = [];
  async acquire(signal?: AbortSignal): Promise<() => void> {
    signal?.throwIfAborted();
    if (this.running < 2) { this.running++; return this.release(); }
    if (this.waiting.length >= 4) throw new DomainError('SERVER_BUSY');
    return new Promise((resolve, reject) => {
      const entry = { resolve, reject, signal, abort: () => {
        const index = this.waiting.indexOf(entry);
        if (index >= 0) this.waiting.splice(index, 1);
        reject(new DomainError('INVALID_REQUEST'));
      } };
      this.waiting.push(entry); signal?.addEventListener('abort', entry.abort, { once: true });
    });
  }
  private release() {
    let released = false;
    return () => {
      if (released) return; released = true;
      const next = this.waiting.shift();
      if (next) { next.signal?.removeEventListener('abort', next.abort); next.resolve(this.release()); }
      else this.running--;
    };
  }
}
