import { createBrowserClient } from "job-application-core";
import { AppError } from "../util/errors.js";
import { BACK, PATHS, SITE } from "../config.js";

const client = createBrowserClient();

export const browser = client;

export interface ApiResult {
  status: number;
  json: unknown;
  text: string;
}

/**
 * The candidate space keeps a JWT in localStorage and calls the back API from the
 * page, so an out-of-page request cannot authenticate. Every API call therefore
 * runs as an XHR inside the signed-in page, and only the response comes back.
 */
function apiScript(method: string, path: string, body: string | null): string {
  const url = `${BACK.origin}${BACK.api}${path}`;
  return `(async () => {
    const raw = localStorage.getItem("jwt_info") || "{}";
    let info = {};
    try { info = JSON.parse(raw); } catch (error) { info = {}; }
    const token = info && info.token ? String(info.token) : "";
    if (!token) return { status: 401, text: "", json: null, reason: "no_token" };
    return await new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open(${JSON.stringify(method)}, ${JSON.stringify(url)});
      xhr.setRequestHeader("Accept", "application/json");
      xhr.setRequestHeader("Authorization", "Bearer " + token);
      ${body === null ? "" : `xhr.setRequestHeader("Content-Type", "application/json");`}
      xhr.timeout = 30000;
      xhr.onload = () => {
        const text = xhr.responseText || "";
        let json = null;
        try { json = JSON.parse(text); } catch (error) { json = null; }
        resolve({ status: xhr.status, text, json });
      };
      xhr.onerror = () => resolve({ status: 0, text: "", json: null });
      xhr.ontimeout = () => resolve({ status: 0, text: "", json: null, reason: "timeout" });
      xhr.send(${body === null ? "null" : JSON.stringify(body)});
    });
  })()`;
}

/** Make sure the controlled tab is on the candidate space before touching localStorage. */
export async function openPortal(path: string = PATHS.profil, settleMs = 2500): Promise<{ url: string; title: string }> {
  const result = await client.goto(`${SITE.origin}${path}`);
  if (/just a moment|verify you are human/i.test(result.title)) {
    throw new AppError("SESSION_EXPIRED", `${SITE.name} is showing a human-verification page. Solve it in the controlled browser, then retry.`);
  }
  await client.wait(settleMs);
  return result;
}

export async function sessionState(): Promise<{ url: string; title: string }> {
  return client.state();
}

export async function api(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<ApiResult> {
  const state = await client.state();
  if (!String(state.url ?? "").startsWith(SITE.origin)) {
    throw new AppError(
      "SESSION_EXPIRED",
      `The controlled browser is not on ${SITE.origin}. Call openPortal first (the JWT lives in that page's localStorage).`,
      { url: state.url },
    );
  }
  const payload = body === undefined ? null : JSON.stringify(body);
  const result = (await client.evaluate(apiScript(method, path, payload))) as ApiResult & { reason?: string };
  if (result.status === 401 || result.status === 403) {
    throw new AppError(
      "SESSION_EXPIRED",
      `${SITE.name} rejected the session (HTTP ${result.status}). Sign in at ${SITE.origin}${PATHS.login} in the controlled browser, then retry.`,
      { status: result.status, reason: result.reason ?? null },
    );
  }
  if (result.status === 0) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `The ${SITE.name} API did not answer (${result.reason ?? "network error"}).`);
  }
  if (result.status >= 400) {
    throw new AppError("UPSTREAM_UNAVAILABLE", `The ${SITE.name} API answered HTTP ${result.status}.`, {
      body: String(result.text ?? "").slice(0, 300),
    });
  }
  return result;
}

/** Read one personal-information field from the page's own form (the saved source of truth). */
export async function readFormFields(): Promise<Array<{ label: string; value: string }>> {
  return (await client.evaluate(`(() => {
    const labelFor = (el) => {
      const wrapper = el.closest('.ant-form-item, .form-group, div');
      const label = wrapper && wrapper.querySelector('label');
      return label ? label.innerText.trim().replace(/\\*/g, "") : null;
    };
    return [...document.querySelectorAll('input[type=text], textarea')]
      .filter((el) => el.offsetParent)
      .map((el) => ({ label: labelFor(el) || "", value: String(el.value || "") }));
  })()`)) as Array<{ label: string; value: string }>;
}

/** Write one field through React's own change path. Returns the value the input holds after the write. */
export async function fillFieldByLabel(label: string, value: string): Promise<string> {
  const result = await client.evaluate(`(() => {
    const labelFor = (el) => {
      const wrapper = el.closest('.ant-form-item, .form-group, div');
      const text = wrapper && wrapper.querySelector('label');
      return text ? text.innerText.trim().replace(/\\*/g, "") : null;
    };
    const target = [...document.querySelectorAll('input[type=text], textarea')]
      .filter((el) => el.offsetParent)
      .find((el) => (labelFor(el) || "").toLowerCase() === ${JSON.stringify(label.toLowerCase())});
    if (!target) return null;
    const prototype = target.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value").set;
    setter.call(target, ${JSON.stringify(value)});
    target.dispatchEvent(new Event("input", { bubbles: true }));
    target.dispatchEvent(new Event("change", { bubbles: true }));
    return target.value;
  })()`);
  if (result === null) throw new AppError("NOT_FOUND", `No field labelled "${label}" on the profile form.`);
  return String(result);
}

export async function clickButton(text: RegExp): Promise<boolean> {
  const pattern = text.source;
  const flags = text.flags;
  return Boolean(
    await client.evaluate(`(() => {
      const matcher = new RegExp(${JSON.stringify(pattern)}, ${JSON.stringify(flags)});
      const button = [...document.querySelectorAll('button')].find((el) => matcher.test((el.innerText || "").trim()));
      if (!button) return false;
      button.click();
      return true;
    })()`),
  );
}

export { SITE, PATHS };
