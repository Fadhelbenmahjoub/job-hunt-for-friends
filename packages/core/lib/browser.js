// Shared client for the local browser controller (tools/browser/server.mjs).
//
// New servers must use this instead of writing their own HTTP wrapper. The
// controller drives one visible Chrome window that the human can see and take
// over; it is the only allowed way past Cloudflare, CAPTCHA and OTP pages.
import fs from "node:fs";
import { AppError } from "./errors.js";
import { FORM_SNAPSHOT_SCRIPT, dateInputScript } from "./form.js";
import { BROWSER_URL, paths } from "./paths.js";

const CHALLENGE = /just a moment|verify you are human|attention required|checking your browser/i;

/**
 * @param {{url?: string, tokenFile?: string}} [options]
 */
export function createBrowserClient(options = {}) {
  const base = options.url ?? BROWSER_URL;
  const tokenFile = options.tokenFile ?? paths.browserToken;

  function token() {
    if (!fs.existsSync(tokenFile)) {
      throw new AppError(
        "UPSTREAM_UNAVAILABLE",
        `Browser token file not found: ${tokenFile}. Start the controller with \`npm run browser\` in the job-hunt workspace.`
      );
    }
    return fs.readFileSync(tokenFile, "utf8").trim();
  }

  async function call(method, route, body) {
    let response;
    try {
      response = await fetch(`${base}${route}`, {
        method,
        headers: { "content-type": "application/json", "x-browser-token": token() },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch {
      throw new AppError(
        "UPSTREAM_UNAVAILABLE",
        "Browser controller is not running. Start it with `npm run browser` in the job-hunt workspace."
      );
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) {
      throw new AppError("UPSTREAM_UNAVAILABLE", data.error || `Browser call failed: ${route}`);
    }
    return data;
  }

  const client = {
    url: base,
    health: async () => {
      try {
        const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(4000) });
        return response.ok ? await response.json() : { ok: false };
      } catch {
        return { ok: false };
      }
    },
    state: () => call("GET", "/state"),
    goto: (url, waitUntil) => call("POST", "/goto", { url, ...(waitUntil ? { waitUntil } : {}) }),
    newTab: (url) => call("POST", "/newTab", url ? { url } : {}),
    text: (maxChars = 20_000) => call("POST", "/text", { maxChars }),
    html: (maxChars = 200_000) => call("POST", "/html", { maxChars }),
    evaluate: async (script) => (await call("POST", "/eval", { script })).result,
    click: (selector, force = false, timeout) => call("POST", "/click", { selector, force, ...(timeout ? { timeout } : {}) }),
    fill: (selector, value) => call("POST", "/fill", { selector, value }),
    type: (selector, value, delay = 40) => call("POST", "/type", { selector, value, delay }),
    select: (selector, option) =>
      call("POST", "/select", typeof option === "string" ? { selector, value: option } : { selector, ...option }),
    press: (key) => call("POST", "/press", { key }),
    waitFor: (selector, timeout = 20_000) => call("POST", "/waitFor", { selector, timeout }),
    wait: (ms) => call("POST", "/wait", { ms: Math.min(Math.max(0, ms), 60_000) }),
    setFiles: (selector, files) => call("POST", "/setFiles", { selector, files }),
    setCookies: async (cookies) => (await call("POST", "/cookies", { cookies })).count,
    /** Write the browser's cookies for one site to a jar file. Values never pass through this process. */
    exportCookies: (url, file, names) => call("POST", "/exportCookies", { url, file, ...(names ? { names } : {}) }),
    screenshot: (name, fullPage = false) => call("POST", "/screenshot", { name, fullPage }),
    pdf: (filePath) => call("POST", "/pdf", { path: filePath }),
    tabs: () => call("GET", "/tabs"),
    useTab: (index) => call("POST", "/use", { index }),
    /** Navigate and fail with SESSION_EXPIRED when a bot challenge is showing. */
    open: async (url, portal = "The site") => {
      const result = await call("POST", "/goto", { url });
      if (CHALLENGE.test(String(result.title ?? ""))) {
        throw new AppError(
          "SESSION_EXPIRED",
          `${portal} is showing a human-verification page. Solve it in the controlled browser window, then retry.`,
          { url: result.url }
        );
      }
      return result;
    }
  };
  return client;
}

/**
 * Load a saved cookie jar into the controlled browser, e.g. after Chrome was
 * restarted and session cookies were lost. Returns how many cookies were set.
 * Cookie values never appear in the return value or in errors.
 *
 * @param {ReturnType<typeof createBrowserClient>} client
 * @param {string} cookieFile
 * @returns {Promise<number>}
 */
export async function restoreBrowserSession(client, cookieFile) {
  if (!cookieFile || !fs.existsSync(cookieFile)) return 0;
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(cookieFile, "utf8"));
  } catch {
    return 0;
  }
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.cookies) ? parsed.cookies : [];
  const cookies = [];
  for (const cookie of list) {
    if (!cookie || typeof cookie.name !== "string" || typeof cookie.value !== "string" || !cookie.domain) continue;
    const expires = cookie.expires ?? cookie.expirationDate;
    cookies.push({
      name: cookie.name,
      value: cookie.value,
      // Tolerate jars pasted through Markdown, where ".site.com" became ".[site.com](https://site.com)".
      domain: String(cookie.domain).replace(/\[([^\]]+)\]\([^)]*\)/, "$1"),
      path: cookie.path || "/",
      httpOnly: Boolean(cookie.httpOnly),
      secure: Boolean(cookie.secure),
      ...(typeof expires === "number" && expires > 0 ? { expires: Math.floor(expires) } : {})
    });
  }
  if (cookies.length === 0) return 0;
  return client.setCookies(cookies);
}

/**
 * Adapt a browser client to the driver that `runManualApply` expects. A click
 * that opens a new tab (how job boards hand off to employer sites) is followed.
 *
 * @param {ReturnType<typeof createBrowserClient>} client
 */
export function manualApplyDriver(client) {
  return {
    goto: (url) => client.goto(url),
    newTab: (url) => client.newTab(url),
    snapshot: () => client.evaluate(FORM_SNAPSHOT_SCRIPT),
    fill: async (selector, value) => {
      try {
        return await client.fill(selector, value);
      } catch (error) {
        // Date pickers keep the input read-only: typing is refused, the picker has to be told the date.
        if (!/not editable|readonly|read-only/i.test(String(error?.message ?? error))) throw error;
        const result = await client.evaluate(dateInputScript(selector, value));
        if (!result?.ok) throw new AppError("UPSTREAM_UNAVAILABLE", `Could not set the read-only field: ${result?.reason ?? "no value after setting"}`);
        return result;
      }
    },
    select: (selector, option) =>
      client.select(selector, option.options ? { options: option.options } : option.value ? { value: option.value } : { label: option.label }),
    click: async (selector) => {
      const before = await client.tabs();
      try {
        await client.click(selector, false, 6000);
      } catch (error) {
        // Styled radios and checkboxes hide the real input under a label that "intercepts pointer events"
        // (Recruitee, many React kits). A forced click lands on that label, which is what a person clicks.
        if (!/intercepts pointer events|outside of the viewport|element is not visible|not stable/i.test(String(error?.message ?? error))) throw error;
        await client.click(selector, true);
      }
      await client.wait(700);
      const after = await client.tabs();
      if (after.tabs.length > before.tabs.length) await client.useTab(after.tabs.length - 1);
    },
    upload: (selector, files) => client.setFiles(selector, files),
    wait: (ms) => client.wait(ms),
    settle: async () => {
      await client.wait(300);
      return client.state();
    }
  };
}
