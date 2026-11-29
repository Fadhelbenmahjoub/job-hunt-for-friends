import { RateLimiter, createBrowserClient, withRetry } from "job-application-core";
import { BROWSER, SITE } from "../config.js";
import { AppError } from "../util/errors.js";

const limiter = new RateLimiter({ maxConcurrency: 1, minGapMs: 300 });
const browser = createBrowserClient(BROWSER);

const SIGN_IN_HELP =
  "Tunisie Freelance is not signed in. Open https://tunisiefreelance.tn/fr/login in the controlled browser window, sign in, then retry.";

/** Public reads (job board) need no login and no browser. */
export async function publicGet<T>(path: string): Promise<T> {
  if (!path.startsWith("/api/")) throw new AppError("INVALID_INPUT", `Not an API path: ${path}`);
  return limiter.run(() =>
    withRetry(
      async () => {
        const response = await fetch(`${SITE.origin}${path}`, {
          headers: { accept: "application/json", "accept-language": "fr", "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36" },
          signal: AbortSignal.timeout(25_000),
        });
        if (response.status === 404) throw new AppError("NOT_FOUND", `Tunisie Freelance has nothing at ${path}.`);
        if (response.status === 429) throw new AppError("RATE_LIMITED", "Tunisie Freelance rate limit reached. Wait a minute.");
        if (response.status >= 500) throw new AppError("UPSTREAM_UNAVAILABLE", `Tunisie Freelance returned HTTP ${response.status}.`);
        try {
          return (await response.json()) as T;
        } catch {
          throw new AppError("PARSE_FAILED", `Expected JSON from ${path}.`);
        }
      },
      { attempts: 3, shouldRetry: (error) => error instanceof AppError && error.code === "UPSTREAM_UNAVAILABLE" },
    ),
  );
}

/**
 * Build the in-page script for an authenticated call. Exported for unit tests:
 * it may use the access token but must never return it.
 *
 * Why in the page: the refresh cookie is httpOnly and SINGLE-USE (every refresh
 * rotates it). Doing the refresh inside the signed-in browser lets the browser
 * keep its own cookie current. A copy of that cookie kept in a file would be
 * invalidated by the first refresh.
 */
export function buildAuthedScript(method: string, path: string, body?: unknown): string {
  if (!path.startsWith("/api/")) throw new AppError("INVALID_INPUT", `Not an API path: ${path}`);
  return `(async () => {
  const KEY = "__mcp_access";
  const claims = (token) => { try { return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch { return null; } };
  const csrf = async () => {
    const response = await fetch("/api/csrf-token", { credentials: "include" });
    return (await response.json()).csrfToken;
  };
  let access = sessionStorage.getItem(KEY);
  const exp = access ? (claims(access) || {}).exp : 0;
  if (!access || !exp || exp * 1000 < Date.now() + 30000) {
    const refreshed = await fetch("/api/user/refresh-token", {
      method: "POST", credentials: "include",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": await csrf() }, body: "{}",
    });
    if (!refreshed.ok) return { status: refreshed.status, signedOut: true };
    access = (await refreshed.json()).accessToken;
    if (!access) return { status: 401, signedOut: true };
    sessionStorage.setItem(KEY, access);
  }
  const headers = { Authorization: "Bearer " + access, "Content-Type": "application/json", "Accept-Language": "fr", "X-User-Locale": "fr" };
  if (${JSON.stringify(method)} !== "GET") headers["X-CSRF-Token"] = await csrf();
  const response = await fetch(${JSON.stringify(path)}, {
    method: ${JSON.stringify(method)}, credentials: "include", headers,
    ${body === undefined ? "" : `body: ${JSON.stringify(JSON.stringify(body))},`}
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 300) }; }
  return { status: response.status, data };
})()`;
}

async function ensureOrigin(): Promise<void> {
  const health = await browser.health();
  if (!health.ok) {
    throw new AppError(
      "UPSTREAM_UNAVAILABLE",
      "The browser controller is not running. Start it with `npm run browser` in the job-hunt workspace.",
    );
  }
  const state = await browser.state();
  // A bare JSON page on the same origin: cookies apply, and the site's own app (which also refreshes
  // the token) is not running, so it cannot race with this call.
  if (!String(state.url ?? "").startsWith(`${SITE.origin}/api/`)) {
    await browser.open(`${SITE.origin}/api/csrf-token`, SITE.name);
  }
}

export async function authed<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  await ensureOrigin();
  const result = await browser.evaluate<{ status: number; data?: unknown; signedOut?: boolean }>(
    buildAuthedScript(method, path, body),
  );
  if (!result || result.signedOut || result.status === 401) throw new AppError("SESSION_EXPIRED", SIGN_IN_HELP);
  if (result.status === 403) {
    const message = (result.data as { message?: string } | null)?.message;
    throw new AppError("UNSUPPORTED", `Tunisie Freelance refused ${path}${message ? `: ${message}` : "."}`, { response: result.data });
  }
  if (result.status === 404) throw new AppError("NOT_FOUND", `Tunisie Freelance has nothing at ${path}.`);
  if (result.status === 429) throw new AppError("RATE_LIMITED", "Tunisie Freelance rate limit reached. Wait a minute.");
  if (result.status >= 400) {
    const message = (result.data as { message?: string } | null)?.message;
    throw new AppError("FORM_REJECTED", `Tunisie Freelance returned HTTP ${result.status} for ${path}${message ? `: ${message}` : "."}`, {
      response: result.data,
    });
  }
  return result.data as T;
}
