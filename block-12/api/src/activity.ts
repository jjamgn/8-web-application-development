export class Activity {
  #active = new Set<Promise<unknown>>();

  run<T>(operation: () => T | PromiseLike<T>): Promise<T> {
    const task = Promise.resolve().then(operation);
    this.#active.add(task);
    const settle = () => this.#active.delete(task);
    void task.then(settle, settle);
    return task;
  }

  async drain(): Promise<void> {
    while (this.#active.size) await Promise.allSettled(this.#active);
  }
}
