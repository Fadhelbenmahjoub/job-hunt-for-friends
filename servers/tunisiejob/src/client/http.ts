import fs from "node:fs";
import path from "node:path";
import { COOKIE_FILE, HTTP, SITE } from "../config.js";
import { RateLimiter } from "job-application-core";
import { AppError } from "../util/errors.js";

export interface CookieRecord {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  expirationDate?: number;
}

const limiter = new RateLimiter({ maxConcurrency: 2, minGapMs: HTTP.minGapMs });

let cache: { jar: Map<string, CookieRecord>; mtimeMs: number } | null = null;
let dirty = false;

function loadJar(): Map<string, CookieRecord> {
  // Every read goes through here (assertSession, hasSession, cookieHeader), so a login saved by
  // `npm run session` is picked up by an already running server without a restart.
  refreshIfChanged();
  if (cache) return cache.jar;
  const jar = new Map<string, CookieRecord>();
  let mtimeMs = 0;
  if (fs.existsSync(COOKIE_FILE)) {
    mtimeMs = fs.statSync(COOKIE_FILE).mtimeMs;
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(COOKIE_FILE, "utf8"));
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item !== "object") continue;
          const record = item as Record<string, unknown>;
          if (typeof record.name !== "string" || typeof record.value !== "string") continue;
          jar.set(record.name, {
            name: record.name,
            value: record.value,
            domain: typeof record.domain === "string" ? record.domain : undefined,
            path: typeof record.path === "string" ? record.path : undefined,
            expirationDate:
              typeof record.expirationDate === "number" ? record.expirationDate : undefined,
          });
        }
      }
    } catch {
      // A corrupt jar must not crash read-only tooling; authenticated calls will fail loudly.
    }
  }
  cache = { jar, mtimeMs };
  return jar;
}

/** Re-read the jar when another process (or the user) refreshed the session. */
function refreshIfChanged(): void {
  if (!cache) return;
  if (!fs.existsSync(COOKIE_FILE)) return;
  const mtimeMs = fs.statSync(COOKIE_FILE).mtimeMs;
  if (mtimeMs !== cache.mtimeMs && !dirty) {
    cache = null;
  }
}

export function cookieHeader(): string | undefined {
  const jar = loadJar();
  if (jar.size === 0) return undefined;
  return [...jar.values()].map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
}

export function hasSession(): boolean {
  return loadJar().has("sessionid");
}

export function csrfToken(): string | null {
  const value = loadJar().get("csrftoken")?.value;
  return value ? value : null;
}

export function saveCookies(): string {
  const jar = loadJar();
  fs.mkdirSync(path.dirname(COOKIE_FILE), { recursive: true });
  fs.writeFileSync(
    COOKIE_FILE,
    `${JSON.stringify(
      [...jar.values()].map(({ name, value, domain, path: cookiePath, expirationDate }) => ({
        name,
        value,
        domain: domain ?? ".tunisiejob.tn",
        path: cookiePath ?? "/",
        ...(expirationDate ? { expirationDate } : {}),
      })),
      null,
      2,
    )}\n`,
    "utf8",
  );
  cache = { jar, mtimeMs: fs.statSync(COOKIE_FILE).mtimeMs };
  dirty = false;
  return COOKIE_FILE;
}

function absorb(headers: Headers): void {
  const jar = loadJar();
  const lines = typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];
  for (const line of lines) {
    const [pair] = line.split(";");
    const index = pair.indexOf("=");
    if (index <= 0) continue;
    const name = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    if (!name) continue;
    if (!value || /^"?deleted"?$/i.test(value)) {
      if (jar.delete(name)) dirty = true;
      continue;
    }
    const previous = jar.get(name)?.value;
    if (previous !== value) dirty = true;
    jar.set(name, { name, value, domain: ".tunisiejob.tn", path: "/" });
  }
}

export interface HttpResult {
  status: number;
  body: string;
  finalUrl: string;
  headers: Headers;
}

export interface HttpOptions {
  method?: "GET" | "POST";
  /** URL-encoded fields. Handles the CSRF token and Referer automatically. */
  form?: Record<string, string> | URLSearchParams;
  headers?: Record<string, string>;
  timeoutMs?: number;
  retries?: number;
  /** Skip the cookie header (public reads that must not look signed-in). */
  anonymous?: boolean;
}

function buildBody(form: Record<string, string> | URLSearchParams): URLSearchParams {
  const body = form instanceof URLSearchParams ? new URLSearchParams(form) : new URLSearchParams(form);
  const token = csrfToken();
  if (token && !body.has("csrfmiddlewaretoken")) body.set("csrfmiddlewaretoken", token);
  return body;
}

export async function request(urlOrPath: string, options: HttpOptions = {}): Promise<HttpResult> {
  refreshIfChanged();
  const url = urlOrPath.startsWith("http") ? urlOrPath : `${SITE.origin}${urlOrPath}`;
  const maxAttempts = options.retries ?? HTTP.retries;
  const timeoutMs = options.timeoutMs ?? HTTP.timeoutMs;
  const method = options.method ?? "GET";

  return limiter.run(async () => {
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const body = method === "POST" && options.form ? buildBody(options.form) : undefined;
        const cookie = options.anonymous ? undefined : cookieHeader();
        const response = await fetch(url, {
          method,
          redirect: "follow",
          signal: controller.signal,
          body,
          headers: {
            Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
            "Accept-Language": HTTP.acceptLanguage,
            "User-Agent": HTTP.userAgent,
            ...(cookie ? { Cookie: cookie } : {}),
            ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
            ...(method === "POST" ? { Referer: url, Origin: SITE.origin } : {}),
            ...options.headers,
          },
        });
        absorb(response.headers);
        // TunisieJob cycles the Django session key on every response, so the
        // jar must be written back immediately: a later process that boots from
        // a stale sessionid loses everything saved in the previous session.
        if (dirty && (hasSession() || fs.existsSync(COOKIE_FILE))) {
          try {
            saveCookies();
          } catch {
            // Persisting the jar is best-effort; the in-memory jar still works.
          }
        }
        const text = await response.text();
        if ((response.status === 429 || response.status >= 500) && attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
          continue;
        }
        return { status: response.status, body: text, finalUrl: response.url || url, headers: response.headers };
      } catch (error) {
        lastError = error;
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
        }
      } finally {
        clearTimeout(timer);
      }
    }
    const message =
      lastError instanceof Error && lastError.name === "AbortError"
        ? `TunisieJob request timed out after ${timeoutMs} ms: ${url}`
        : `TunisieJob request failed after ${maxAttempts} attempts: ${url}`;
    throw new AppError("UPSTREAM_UNAVAILABLE", message);
  });
}

export async function getJson<T>(pathOrUrl: string): Promise<T> {
  const response = await request(pathOrUrl, { headers: { Accept: "application/json" } });
  if (response.status !== 200) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `TunisieJob API returned ${response.status}: ${pathOrUrl}`);
  }
  try {
    return JSON.parse(response.body) as T;
  } catch {
    throw new AppError("PARSE_FAILED", `TunisieJob API did not return JSON: ${pathOrUrl}`);
  }
}

/** GET a page and return its CSRF token, refreshing the jar when it is stale. */
export async function csrfFromPage(url: string): Promise<{ html: string; finalUrl: string; token: string }> {
  const response = await request(url);
  if (response.status !== 200) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `TunisieJob page returned ${response.status}: ${url}`);
  }
  const token =
    /name="csrfmiddlewaretoken" value="([^"]+)"/.exec(response.body)?.[1] ??
    csrfToken() ??
    "";
  if (!token) {
    throw new AppError("PARSE_FAILED", `TunisieJob page has no CSRF token: ${url}`);
  }
  return { html: response.body, finalUrl: response.finalUrl, token };
}

export function assertSession(): void {
  if (!hasSession()) {
    throw new AppError(
      "SESSION_EXPIRED",
      `TunisieJob session cookie is missing. Log in once and save the jar at ${COOKIE_FILE}.`,
    );
  }
}
