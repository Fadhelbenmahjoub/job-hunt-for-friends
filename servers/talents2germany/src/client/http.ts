import { HTTP, SITE } from "../config.js";
import { AppError } from "../util/errors.js";
import { cookieHeader, loadCookies } from "./session.js";

export interface HttpResponse {
  status: number;
  body: string;
  finalUrl: string;
}

export async function getPage(pathname: string): Promise<HttpResponse> {
  const cookies = loadCookies();
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= HTTP.retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HTTP.timeoutMs);
    try {
      const response = await fetch(SITE.origin + pathname, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          "Accept-Language": HTTP.acceptLanguage,
          "User-Agent": HTTP.userAgent,
          Cookie: cookieHeader(cookies),
        },
      });
      const body = await response.text();
      if (response.status === 429 || response.status >= 500) {
        if (attempt < HTTP.retries) {
          await new Promise((r) => setTimeout(r, 500 * attempt));
          continue;
        }
      }
      return { status: response.status, body, finalUrl: response.url || SITE.origin + pathname };
    } catch (error) {
      lastError = error;
      if (attempt < HTTP.retries) await new Promise((r) => setTimeout(r, 500 * attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  throw new AppError(
    "UPSTREAM_UNAVAILABLE",
    lastError instanceof Error && lastError.name === "AbortError"
      ? `Talents2Germany request timed out after ${HTTP.timeoutMs} ms`
      : `Talents2Germany request failed after ${HTTP.retries} attempts: ${pathname}`,
  );
}