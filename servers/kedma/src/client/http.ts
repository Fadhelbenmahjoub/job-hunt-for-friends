import { HTTP } from "../config.js";
import { AppError } from "../util/errors.js";
import { sleep } from "../util/cache.js";

class Scheduler {
  private active = 0;
  private readonly queue: Array<() => void> = [];
  private nextSlot = 0;

  constructor(
    private readonly maxConcurrency: number,
    private readonly minGapMs: number,
  ) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      await this.waitGap();
      return await task();
    } finally {
      this.release();
    }
  }

  private acquire(): Promise<void> {
    if (this.active < this.maxConcurrency) {
      this.active += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.queue.push(resolve);
    });
  }

  private release(): void {
    this.active -= 1;
    const next = this.queue.shift();
    if (next) {
      this.active += 1;
      next();
    }
  }

  private async waitGap(): Promise<void> {
    const now = Date.now();
    const slot = Math.max(now, this.nextSlot);
    this.nextSlot = slot + this.minGapMs;
    if (slot > now) {
      await sleep(slot - now);
    }
  }
}

const scheduler = new Scheduler(HTTP.concurrency, HTTP.minGapMs);

export interface HttpResponse {
  status: number;
  body: string;
  finalUrl: string;
  headers: Headers;
}

function backoffMs(attempt: number): number {
  const base = 300 * 2 ** Math.max(0, attempt - 1);
  return base + Math.floor(Math.random() * 150);
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const seconds = Number.parseFloat(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, HTTP.maxRetryAfterMs);
  }
  const date = Date.parse(value);
  if (Number.isFinite(date)) {
    return Math.min(Math.max(0, date - Date.now()), HTTP.maxRetryAfterMs);
  }
  return null;
}

export async function httpGet(
  url: string,
  options: { accept?: string; timeoutMs?: number; retries?: number } = {},
): Promise<HttpResponse> {
  const maxAttempts = options.retries ?? HTTP.retries;
  const timeoutMs = options.timeoutMs ?? HTTP.timeoutMs;
  const accept = options.accept ?? "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8";

  return scheduler.run(async () => {
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(url, {
          redirect: "follow",
          signal: controller.signal,
          headers: {
            Accept: accept,
            "Accept-Language": HTTP.acceptLanguage,
            "User-Agent": HTTP.userAgent,
          },
        });
        const body = await response.text();

        if ((response.status === 429 || response.status >= 500) && attempt < maxAttempts) {
          const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
          await sleep(retryAfter ?? backoffMs(attempt));
          continue;
        }

        return {
          status: response.status,
          body,
          finalUrl: response.url || url,
          headers: response.headers,
        };
      } catch (error) {
        lastError = error;
        if (attempt < maxAttempts) {
          await sleep(backoffMs(attempt));
        }
      } finally {
        clearTimeout(timer);
      }
    }

    const message =
      lastError instanceof Error && lastError.name === "AbortError"
        ? `Request timed out after ${timeoutMs} ms: ${url}`
        : `Request failed after ${maxAttempts} attempts: ${url}`;
    throw new AppError("UPSTREAM_UNAVAILABLE", message);
  });
}
