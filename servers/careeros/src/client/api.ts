import { createBrowserClient } from "job-application-core";
import { BROWSER, SITE } from "../config.js";
import { AppError } from "../util/errors.js";

/**
 * CareerOS signs in through an identity provider and keeps a bearer token in
 * the page's localStorage; there is no usable cookie. Every API call is
 * therefore made from inside the signed-in page of the controlled browser.
 * The token is read and used inside the page and never returned to this
 * process, logged or stored.
 */
const browser = createBrowserClient(BROWSER);

const SIGN_IN_HELP =
  "CareerOS is not signed in. Open https://app.thecareeros.com in the controlled browser window, sign in, then retry.";

async function ensureAppPage(): Promise<void> {
  const health = await browser.health();
  if (!health.ok) {
    throw new AppError(
      "UPSTREAM_UNAVAILABLE",
      "The browser controller is not running. Start it with `npm run browser` in the job-hunt workspace.",
    );
  }
  const state = await browser.state();
  if (!String(state.url ?? "").startsWith(SITE.origin)) {
    await browser.open(`${SITE.origin}/app/jobs`, SITE.name);
    await browser.wait(1500);
  }
}

/** Build the in-page script. Exported for unit tests: it must never return the token. */
export function buildFetchScript(method: string, path: string, body?: unknown): string {
  if (!path.startsWith("/api/")) throw new AppError("INVALID_INPUT", `Not a CareerOS API path: ${path}`);
  return `(async () => {
  const token = localStorage.getItem("token");
  if (!token) return { status: 401, signedOut: true };
  const response = await fetch(${JSON.stringify(path)}, {
    method: ${JSON.stringify(method)},
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    ${body === undefined ? "" : `body: ${JSON.stringify(JSON.stringify(body))},`}
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 300) }; }
  return { status: response.status, data };
})()`;
}

export async function api<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  await ensureAppPage();
  const result = await browser.evaluate<{ status: number; data?: unknown; signedOut?: boolean }>(
    buildFetchScript(method, path, body),
  );
  if (!result || result.signedOut || result.status === 401) throw new AppError("SESSION_EXPIRED", SIGN_IN_HELP);
  if (result.status === 403) throw new AppError("UNSUPPORTED", `CareerOS refused ${path}: this account is not allowed to do that.`);
  if (result.status === 404) throw new AppError("NOT_FOUND", `CareerOS has nothing at ${path}.`);
  if (result.status === 429) throw new AppError("RATE_LIMITED", "CareerOS rate limit reached. Wait a minute.");
  if (result.status >= 400) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `CareerOS returned HTTP ${result.status} for ${path}.`, { response: result.data });
  }
  return result.data as T;
}
