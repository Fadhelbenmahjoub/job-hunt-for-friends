import fs from "node:fs";
import { BROWSER } from "../config.js";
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
  if (!response.ok) throw new AppError("UPSTREAM_UNAVAILABLE", "Browser controller is not running.");
  return (await response.json()) as { ok: boolean; url: string; title: string };
}

export async function goto(url: string): Promise<{ url: string; title: string }> {
  return call("POST", "/goto", { url });
}

export async function newTab(url: string): Promise<{ url: string; title: string }> {
  return call("POST", "/newTab", { url });
}

export async function browserState(): Promise<{ url: string; title: string }> {
  return call("GET", "/state");
}

export async function pageText(maxChars = 20_000): Promise<{ url: string; title: string; text: string }> {
  return call("POST", "/text", { maxChars });
}

export async function pageHtml(maxChars = 200_000): Promise<{ url: string; title: string; html: string }> {
  return call("POST", "/html", { maxChars });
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

export interface BrowserTab {
  index: number;
  url: string;
  title: string;
}

export async function tabs(): Promise<{ activeIndex: number; tabs: BrowserTab[] }> {
  const state = await call<{ ok: boolean; activeIndex: number; tabs: BrowserTab[] }>("GET", "/tabs");
  return { activeIndex: state.activeIndex, tabs: state.tabs };
}

export async function useTab(index: number): Promise<BrowserTab> {
  const result = await call<{ ok: boolean; activeIndex: number; url: string; title: string }>(
    "POST",
    "/use",
    { index },
  );
  return { index: result.activeIndex, url: result.url, title: result.title };
}

export async function ensureBayt(path: string): Promise<{ url: string; title: string }> {
  // Do not hijack whatever tab the human is using: stay put when the active
  // tab is already on Bayt, otherwise work in a tab of our own.
  const state = await browserState().catch(() => null);
  const current = String(state?.url ?? "");
  let result;
  if (/^https?:\/\/([a-z0-9-]+\.)*bayt\.com\//i.test(current)) {
    result = await goto(`https://www.bayt.com${path}`);
  } else {
    result = await newTab(`https://www.bayt.com${path}`);
  }
  if (/just a moment/i.test(result.title)) {
    throw new AppError(
      "SESSION_EXPIRED",
      "Bayt Cloudflare challenge is active. Solve 'Verify you are human' in the controlled browser.",
    );
  }
  const health = await browserHealth();
  if (/just a moment/i.test(health.title)) {
    throw new AppError("SESSION_EXPIRED", "Bayt Cloudflare challenge is active.");
  }
  return result;
}
