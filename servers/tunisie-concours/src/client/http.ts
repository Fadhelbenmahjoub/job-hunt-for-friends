import { HTTP, SITE } from "../config.js";
import { AppError } from "../util/errors.js";

export interface HttpResponse {
  status: number;
  body: string;
  finalUrl: string;
}

export async function getPage(pathname: string, lang: "fr" | "ar" = "fr"): Promise<HttpResponse> {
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
          "Accept-Language": lang === "ar" ? "ar,fr;q=0.8" : HTTP.acceptLanguage,
          "User-Agent": HTTP.userAgent,
        },
      });
      const body = await response.text();
      if ((response.status === 429 || response.status >= 500) && attempt < HTTP.retries) {
        await new Promise((r) => setTimeout(r, 500 * attempt));
        continue;
      }
      if (response.status !== 200) {
        throw new AppError("UPSTREAM_UNAVAILABLE", `Tunisie Concours returned HTTP ${response.status} for ${pathname}`);
      }
      if (HTTP.minGapMs > 0) await new Promise((r) => setTimeout(r, HTTP.minGapMs));
      return { status: response.status, body, finalUrl: response.url || SITE.origin + pathname };
    } catch (error) {
      lastError = error;
      if (error instanceof AppError) throw error;
      if (attempt < HTTP.retries) await new Promise((r) => setTimeout(r, 500 * attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  throw new AppError(
    "UPSTREAM_UNAVAILABLE",
    lastError instanceof Error && lastError.name === "AbortError"
      ? `Tunisie Concours request timed out after ${HTTP.timeoutMs} ms`
      : `Tunisie Concours request failed after ${HTTP.retries} attempts: ${pathname}`,
  );
}
