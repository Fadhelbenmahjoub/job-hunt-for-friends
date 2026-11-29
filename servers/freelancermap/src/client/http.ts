import fs from "node:fs";
import { RateLimiter, loadCookieJar, sessionRemediation, withRetry, type CookieRecord } from "job-application-core";
import { COOKIE_FILE, HTTP, PATHS, SITE } from "../config.js";
import { AppError } from "../util/errors.js";

const limiter = new RateLimiter({ maxConcurrency: 1, minGapMs: HTTP.minGapMs });
/** Only these cookies authenticate; analytics cookies are never sent. */
const AUTH_COOKIES = ["PHPSESSID", "REMEMBERME"];

let jar: CookieRecord[] | null = null;

function cookies(): CookieRecord[] {
  if (!jar) jar = loadCookieJar(COOKIE_FILE).filter((cookie) => AUTH_COOKIES.includes(cookie.name));
  if (jar.length === 0) {
    throw new AppError("SESSION_EXPIRED", sessionRemediation(SITE.name, COOKIE_FILE));
  }
  return jar;
}

/** The site rotates PHPSESSID: keep the jar file current so the next process stays signed in. */
function absorbSetCookie(response: Response): void {
  const fresh = response.headers.getSetCookie?.() ?? [];
  let changed = false;
  for (const line of fresh) {
    const [pair] = line.split(";");
    const index = pair.indexOf("=");
    if (index < 0) continue;
    const name = pair.slice(0, index).trim();
    const value = pair.slice(index + 1).trim();
    if (!AUTH_COOKIES.includes(name) || !value || value === "deleted") continue;
    const current = cookies().find((cookie) => cookie.name === name);
    if (current && current.value !== value) {
      current.value = value;
      changed = true;
    }
  }
  if (!changed || !fs.existsSync(COOKIE_FILE)) return;
  try {
    const stored = JSON.parse(fs.readFileSync(COOKIE_FILE, "utf8")) as Array<Record<string, unknown>>;
    for (const cookie of cookies()) {
      const target = stored.find((item) => item.name === cookie.name);
      if (target) target.value = cookie.value;
    }
    fs.writeFileSync(COOKIE_FILE, `${JSON.stringify(stored, null, 2)}\n`, "utf8");
  } catch {
    // A jar we cannot rewrite is not fatal: the in-memory cookies still work.
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  /** JSON body (object) or multipart body (FormData). */
  body?: Record<string, unknown> | FormData;
  accept?: "html" | "json";
  /** Writes are never retried: a retry could submit twice. */
  retry?: boolean;
}

export interface HttpResult {
  status: number;
  url: string;
  text: string;
}

export async function request(pathOrUrl: string, options: RequestOptions = {}): Promise<HttpResult> {
  const url = pathOrUrl.startsWith("http") ? pathOrUrl : `${SITE.origin}${pathOrUrl}`;
  if (!url.startsWith(SITE.origin)) {
    throw new AppError("INVALID_INPUT", `Refusing to send the session to another host: ${url}`);
  }
  const method = options.method ?? "GET";
  const isForm = options.body instanceof FormData;
  const headers: Record<string, string> = {
    "user-agent": HTTP.userAgent,
    "accept-language": HTTP.acceptLanguage,
    accept: options.accept === "json" ? "application/json" : "text/html,application/xhtml+xml",
    cookie: cookies().map((cookie) => `${cookie.name}=${cookie.value}`).join("; "),
  };
  if (options.accept === "json") headers["x-requested-with"] = "XMLHttpRequest";
  if (options.body && !isForm) headers["content-type"] = "application/json";
  if (method !== "GET") {
    headers.origin = SITE.origin;
    headers.referer = `${SITE.origin}${PATHS.search}`;
  }

  const send = async (): Promise<HttpResult> => {
    const response = await fetch(url, {
      method,
      headers,
      body: options.body ? (isForm ? (options.body as FormData) : JSON.stringify(options.body)) : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(HTTP.timeoutMs),
    });
    absorbSetCookie(response);
    const location = response.headers.get("location") ?? "";
    if ([301, 302, 303].includes(response.status) && location.includes(PATHS.login)) {
      throw new AppError("SESSION_EXPIRED", sessionRemediation(SITE.name, COOKIE_FILE), { url });
    }
    if (response.status === 429) throw new AppError("RATE_LIMITED", "freelancermap rate limit reached. Wait a minute.");
    if (response.status >= 500) throw new AppError("UPSTREAM_UNAVAILABLE", `freelancermap returned HTTP ${response.status}.`);
    return { status: response.status, url, text: await response.text() };
  };

  const retry = options.retry ?? method === "GET";
  return limiter.run(() =>
    retry
      ? withRetry(send, {
          attempts: HTTP.retries + 1,
          shouldRetry: (error) => error instanceof AppError && error.code === "UPSTREAM_UNAVAILABLE",
        })
      : send(),
  );
}

export async function getHtml(pathOrUrl: string): Promise<string> {
  const result = await request(pathOrUrl);
  if (result.status === 404) throw new AppError("NOT_FOUND", `Not found: ${pathOrUrl}`);
  if (result.status >= 400) throw new AppError("UPSTREAM_UNAVAILABLE", `HTTP ${result.status} for ${pathOrUrl}`);
  return result.text;
}

export async function getJson<T>(pathOrUrl: string): Promise<T> {
  const result = await request(pathOrUrl, { accept: "json" });
  if (result.status === 404) throw new AppError("NOT_FOUND", `Not found: ${pathOrUrl}`);
  if (result.status >= 400) throw new AppError("UPSTREAM_UNAVAILABLE", `HTTP ${result.status} for ${pathOrUrl}`);
  try {
    return JSON.parse(result.text) as T;
  } catch {
    throw new AppError("PARSE_FAILED", `Expected JSON from ${pathOrUrl}.`);
  }
}

/** For tests. */
export function resetSession(): void {
  jar = null;
}
