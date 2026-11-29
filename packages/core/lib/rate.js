/**
 * Small concurrency + spacing scheduler used by portal clients that must stay
 * polite. Mirrors the per-server implementations, now shared.
 */
export class RateLimiter {
  /**
   * @param {{maxConcurrency?: number, minGapMs?: number}} [options]
   */
  constructor(options = {}) {
    this.maxConcurrency = Math.max(1, options.maxConcurrency ?? 2);
    this.minGapMs = Math.max(0, options.minGapMs ?? 200);
    this.active = 0;
    this.queue = [];
    this.nextSlot = 0;
  }

  /**
   * @template T
   * @param {() => Promise<T>} task
   * @returns {Promise<T>}
   */
  async run(task) {
    await this.acquire();
    try {
      const now = Date.now();
      const slot = Math.max(now, this.nextSlot);
      this.nextSlot = slot + this.minGapMs;
      if (slot > now) await sleep(slot - now);
      return await task();
    } finally {
      this.release();
    }
  }

  acquire() {
    if (this.active < this.maxConcurrency) {
      this.active += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => this.queue.push(resolve));
  }

  release() {
    this.active -= 1;
    const next = this.queue.shift();
    if (next) {
      this.active += 1;
      next();
    }
  }
}

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

/**
 * Retry an async task on network errors, 429 and 5xx.
 *
 * @template T
 * @param {() => Promise<T>} task
 * @param {{attempts?: number, baseDelayMs?: number, maxDelayMs?: number, shouldRetry?: (error: unknown) => boolean}} [options]
 * @returns {Promise<T>}
 */
export async function withRetry(task, options = {}) {
  const attempts = Math.max(1, options.attempts ?? 3);
  const base = Math.max(1, options.baseDelayMs ?? 300);
  const maxDelay = Math.max(base, options.maxDelayMs ?? 10_000);
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      const retryable = options.shouldRetry ? options.shouldRetry(error) : true;
      if (!retryable || attempt === attempts) break;
      const delay = Math.min(maxDelay, base * 3 ** (attempt - 1));
      await sleep(delay + Math.floor(Math.random() * 100));
    }
  }
  throw lastError;
}
