import type { Response } from 'express';
import { DomainError } from '../../../contracts/index.js';

type Waiter = (granted: boolean) => void;

export class UploadGate {
  #active = 0;
  #waiting: Waiter[] = [];
  #closed = false;

  close(): void {
    this.#closed = true;
    const waiting = this.#waiting.splice(0);
    for (const waiter of waiting) waiter(false);
  }

  async run(response: Response, upload: () => unknown): Promise<void> {
    if (response.destroyed) return;
    if (this.#closed) throw new DomainError('SERVER_BUSY');
    if (this.#active < 2) {
      this.#active += 1;
    } else if (!await this.#wait(response)) {
      if (response.destroyed) return;
      throw new DomainError('SERVER_BUSY');
    }

    try {
      if (this.#closed) throw new DomainError('SERVER_BUSY');
      if (!response.destroyed) await upload();
    } finally {
      const next = this.#waiting.shift();
      if (next) next(true);
      else this.#active -= 1;
    }
  }

  #wait(response: Response): Promise<boolean> {
    if (this.#waiting.length >= 4) throw new DomainError('SERVER_BUSY');
    return new Promise(resolve => {
      const settle: Waiter = granted => {
        response.off('close', cancel);
        resolve(granted);
      };
      const cancel = () => {
        const index = this.#waiting.indexOf(settle);
        if (index !== -1) this.#waiting.splice(index, 1);
        settle(false);
      };
      this.#waiting.push(settle);
      response.once('close', cancel);
    });
  }
}
