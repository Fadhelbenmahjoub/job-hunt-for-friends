import fs from "node:fs";
import { BROWSER, SITE } from "../config.js";
import { AppError } from "../util/errors.js";

function token(): string {
  if (!fs.existsSync(BROWSER.tokenFile)) {
    throw new AppError("INVALID_INPUT", `Browser token file not found: ${BROWSER.tokenFile}`);
  }
  return fs.readFileSync(BROWSER.tokenFile, "utf8").trim();
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${BROWSER.url}${path}`, {
    method,
    headers: { "content-type": "application/json", "x-browser-token": token() },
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
  if (!response.ok) throw new AppError("UPSTREAM_UNAVAILABLE", "Browser controller is not running.");
  return (await response.json()) as { ok: boolean; url: string; title: string };
}

export async function goto(url: string): Promise<{ url: string; title: string }> {
  return call("POST", "/goto", { url });
}

export async function pageText(maxChars = 20_000): Promise<{ url: string; title: string; text: string }> {
  return call("POST", "/text", { maxChars });
}

export async function pageHtml(maxChars = 300_000): Promise<{ url: string; title: string; html: string }> {
  return call("POST", "/html", { maxChars });
}

export async function evaluate<T = unknown>(script: string): Promise<T> {
  const result = await call<{ ok: boolean; result: T }>("POST", "/eval", { script });
  return result.result;
}

export async function fill(selector: string, value: string): Promise<void> {
  await call("POST", "/fill", { selector, value });
}

export async function click(selector: string, force = false): Promise<void> {
  await call("POST", "/click", { selector, force });
}

export async function waitFor(selector: string, timeout = 20_000): Promise<void> {
  await call("POST", "/waitFor", { selector, timeout });
}

export async function selectOption(selector: string, option: { label?: string; value?: string }): Promise<void> {
  await call("POST", "/select", { selector, ...option });
}

export async function setFiles(selector: string, files: string[]): Promise<void> {
  await call("POST", "/setFiles", { selector, files });
}

export async function wait(ms: number): Promise<void> {
  await call("POST", "/wait", { ms });
}

export async function browserState(): Promise<{
  ok: boolean;
  activeIndex: number;
  url: string;
  title: string;
  tabs: Array<{ index: number; url: string; title: string }>;
}> {
  return call("GET", "/state");
}

/**
 * The controller sometimes reports the previously focused page immediately
 * after a navigation; one `/state` round-trip settles it on the active tab.
 */
export async function settle(): Promise<{ url: string; title: string }> {
  await new Promise((resolve) => setTimeout(resolve, 300));
  const state = await browserState();
  return { url: state.url, title: state.title };
}

export async function ensureIndeed(path: string): Promise<{ url: string; title: string }> {
  // The candidate profile lives on profile.indeed.com, not on www.indeed.com.
  const result = await goto(/^https?:/i.test(path) ? path : `${SITE.origin}${path}`);
  if (/just a moment|verify you are human/i.test(result.title)) {
    throw new AppError("SESSION_EXPIRED", "Indeed challenge is active. Solve it in the controlled browser.");
  }
  return result;
}
