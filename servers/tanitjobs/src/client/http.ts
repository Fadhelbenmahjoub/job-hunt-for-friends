import { HTTP } from "../config.js";
import { AppError } from "../util/errors.js";
import { cookieHeader, loadCookies } from "./session.js";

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
      const now = Date.now();
      const slot = Math.max(now, this.nextSlot);
      this.nextSlot = slot + this.minGapMs;
      if (slot > now) await new Promise((resolve) => setTimeout(resolve, slot - now));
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
}

const scheduler = new Scheduler(2, HTTP.minGapMs);

export interface HttpResponse {
  status: number;
  body: string;
  finalUrl: string;
  headers: Headers;
}

export interface HttpOptions {
  method?: "GET" | "POST";
  body?: BodyInit;
  headers?: Record<string, string>;
  timeoutMs?: number;
  retries?: number;
}

export async function httpRequest(url: string, options: HttpOptions = {}): Promise<HttpResponse> {
  const cookies = loadCookies();
  const maxAttempts = options.retries ?? HTTP.retries;
  const timeoutMs = options.timeoutMs ?? HTTP.timeoutMs;

  return scheduler.run(async () => {
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(url, {
          method: options.method ?? "GET",
          redirect: "follow",
          signal: controller.signal,
          body: options.body,
          headers: {
            Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
            "Accept-Language": HTTP.acceptLanguage,
            "User-Agent": HTTP.userAgent,
            Cookie: cookieHeader(cookies),
            ...options.headers,
          },
        });
        const body = await response.text();
        if ((response.status === 429 || response.status >= 500) && attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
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
          await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
        }
      } finally {
        clearTimeout(timer);
      }
    }
    const message =
      lastError instanceof Error && lastError.name === "AbortError"
        ? `TanitJobs request timed out after ${timeoutMs} ms`
        : `TanitJobs request failed after ${maxAttempts} attempts: ${url}`;
    throw new AppError("UPSTREAM_UNAVAILABLE", message);
  });
}

export function assertLoggedIn(html: string, finalUrl: string): void {
  if (
    finalUrl.includes("/login") ||
    /(?:se connecter|connexion requise|identifiez-vous)/i.test(html.slice(0, 20_000))
  ) {
    if (!/Déconnexion|Mon compte/i.test(html)) {
      throw new AppError(
        "SESSION_EXPIRED",
        "TanitJobs session is no longer authenticated. Update tanitjobs-cookies.json.",
      );
    }
  }
}
