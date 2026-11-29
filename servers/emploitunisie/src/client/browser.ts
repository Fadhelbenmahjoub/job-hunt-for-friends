import fs from "node:fs";
import { BROWSER } from "../config.js";
import { AppError } from "../util/errors.js";

export interface BrowserTab {
  index: number;
  url: string;
  title: string;
}

function token(): string {
  if (!fs.existsSync(BROWSER.tokenFile)) {
    throw new AppError("INVALID_INPUT", `Browser token file not found: ${BROWSER.tokenFile}`);
  }
  return fs.readFileSync(BROWSER.tokenFile, "utf8").trim();
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${BROWSER.url}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-browser-token": token(),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await response.json()) as T & { ok?: boolean; error?: string };
  if (!response.ok || data.ok === false) {
    throw new AppError("UPSTREAM_UNAVAILABLE", data.error || `Browser call failed: ${path}`);
  }
  return data;
}

export async function browserHealth(): Promise<{ ok: boolean; url: string; title: string }> {
  const response = await fetch(`${BROWSER.url}/health`);
  if (!response.ok) throw new AppError("UPSTREAM_UNAVAILABLE", "Browser controller is not reachable.");
  return (await response.json()) as { ok: boolean; url: string; title: string };
}

export async function goto(url: string): Promise<{ ok: boolean; url: string; title: string }> {
  return call("POST", "/goto", { url });
}

export async function evaluate<T = unknown>(script: string): Promise<T> {
  const result = await call<{ ok: boolean; result: T }>("POST", "/eval", { script });
  return result.result;
}

export async function click(selector: string, force = false): Promise<void> {
  await call("POST", "/click", { selector, force });
}

export async function fill(selector: string, value: string): Promise<void> {
  await call("POST", "/fill", { selector, value });
}

/** Type with real keystrokes: required by masked/intl-tel inputs that reject direct value assignment. */
export async function type(selector: string, value: string, delay = 40): Promise<void> {
  await call("POST", "/type", { selector, value, delay });
}

export async function select(selector: string, value: string): Promise<void> {
  await call("POST", "/select", { selector, value });
}

export async function waitFor(selector: string, timeout = 20_000): Promise<void> {
  await call("POST", "/waitFor", { selector, timeout });
}

export async function wait(ms: number): Promise<void> {
  await call("POST", "/wait", { ms: Math.min(Math.max(0, ms), 60_000) });
}

export async function setFiles(selector: string, files: string[]): Promise<void> {
  await call("POST", "/setFiles", { selector, files });
}

export async function settle(): Promise<{ url: string; title: string }> {
  await new Promise((resolve) => setTimeout(resolve, 300));
  const state = await call<{ ok: boolean; url: string; title: string }>("GET", "/state");
  return { url: state.url, title: state.title };
}

export async function tabs(): Promise<{ activeIndex: number; tabs: BrowserTab[] }> {
  return call<{ ok: boolean; activeIndex: number; tabs: BrowserTab[] }>("GET", "/tabs");
}

export async function useTab(index: number): Promise<BrowserTab> {
  const result = await call<{ ok: boolean; activeIndex: number; url: string; title: string }>(
    "POST",
    "/use",
    { index },
  );
  return { index: result.activeIndex, url: result.url, title: result.title };
}

/** Load a previously exported cookie jar into the browser context. */
export async function setCookies(
  cookies: Array<{ name: string; value: string; domain?: string; path?: string; httpOnly?: boolean; secure?: boolean }>,
): Promise<number> {
  const result = await call<{ ok: boolean; count: number }>("POST", "/cookies", {
    cookies: cookies.map((cookie) => ({
      name: cookie.name,
      value: cookie.value,
      domain: (cookie.domain || ".emploitunisie.com").replace(/^\./, ""),
      path: cookie.path || "/",
      httpOnly: Boolean(cookie.httpOnly),
      secure: cookie.secure !== false,
      sameSite: "Lax",
    })),
  });
  return result.count;
}

/**
 * Navigate and wait out Cloudflare's automatic JS challenge. A blocker that
 * needs a human is reported as SESSION_EXPIRED instead of being retried.
 */
export async function ensureEmploiTunisie(path: string): Promise<{ url: string; title: string }> {
  const target = `https://www.emploitunisie.com${path}`;
  const blocked = (value: string) => /just a moment|checking your browser|verify you are human/i.test(value);
  let result = await goto(target);
  let title = result.title;

  for (let attempt = 0; attempt < 8 && blocked(title); attempt += 1) {
    await wait(3000);
    const state = await settle();
    title = state.title;
  }
  if (blocked(title)) {
    // Cloudflare sometimes only clears after a fresh navigation.
    result = await goto(target);
    title = result.title;
    for (let attempt = 0; attempt < 8 && blocked(title); attempt += 1) {
      await wait(3000);
      const state = await settle();
      title = state.title;
    }
  }
  if (blocked(title)) {
    throw new AppError(
      "SESSION_EXPIRED",
      "Emploi Tunisie is showing a Cloudflare challenge. Solve 'Verify you are human' in the controlled browser, then retry.",
      { url: result.url },
    );
  }
  return { url: result.url, title };
}

export async function pageText(maxChars = 20_000): Promise<{ url: string; title: string; text: string }> {
  return call("POST", "/text", { maxChars });
}

export async function pageHtml(maxChars = 1_500_000): Promise<{ url: string; title: string; html: string }> {
  return call("POST", "/html", { maxChars });
}
