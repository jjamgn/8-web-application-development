/** A sliding window. Each key stores at most one window's permitted attempts. */
export class RateLimit<Key> {
  #attempts = new Map<Key, number[]>();
  #nextSweep = 0;

  constructor(private readonly limit: number, private readonly windowMs: number) {}

  retryAfter(key: Key, now = Date.now()): number | undefined {
    const cutoff = now - this.windowMs;
    if (now >= this.#nextSweep) {
      for (const [existingKey, attempts] of this.#attempts) {
        const latest = attempts.at(-1);
        if (latest !== undefined && latest <= cutoff) this.#attempts.delete(existingKey);
      }
      this.#nextSweep = now + this.windowMs;
    }

    const current = (this.#attempts.get(key) ?? []).filter(attempt => attempt > cutoff);
    const oldest = current[0];
    if (current.length >= this.limit && oldest !== undefined) {
      return Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
    }
    current.push(now);
    this.#attempts.set(key, current);
    return undefined;
  }
}
