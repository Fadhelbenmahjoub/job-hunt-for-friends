import fs from "node:fs";
import { AppError, sessionRemediation } from "./errors.js";
import { formatHours } from "./dates.js";

/**
 * @typedef {Object} CookieRecord
 * @property {string} name
 * @property {string} value
 * @property {string} [domain]
 * @property {string} [path]
 * @property {number} [expirationDate]
 */

/**
 * Load a Playwright/Chrome cookie export in any of the shapes used locally:
 * a JSON array, `{cookies: [...]}` or a flat `{name: value}` object.
 * Secret values never appear in errors or doctor output.
 *
 * @param {string} file
 * @returns {CookieRecord[]}
 */
export function loadCookieJar(file) {
  if (!file || !fs.existsSync(file)) {
    throw new AppError(
      "SESSION_EXPIRED",
      `Cookie file not found: ${file}. Sign in to the portal in the controlled browser and re-export cookies.`
    );
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    throw new AppError("INVALID_INPUT", `Cookie file is not valid JSON: ${file}`);
  }
  const cookies = normalizeJar(parsed);
  if (cookies.length === 0) {
    throw new AppError("INVALID_INPUT", `No usable cookies found in ${file}.`);
  }
  return cookies;
}

/**
 * @param {unknown} parsed
 * @returns {CookieRecord[]}
 */
function normalizeJar(parsed) {
  /** @type {unknown[]} */
  let list = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === "object" && Array.isArray(/** @type {any} */ (parsed).cookies)) {
    list = /** @type {any} */ (parsed).cookies;
  } else if (parsed && typeof parsed === "object") {
    list = Object.entries(/** @type {Record<string, unknown>} */ (parsed)).map(([name, value]) => ({ name, value }));
  }
  const cookies = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const record = /** @type {Record<string, unknown>} */ (item);
    if (typeof record.name !== "string" || typeof record.value !== "string") continue;
    cookies.push({
      name: record.name,
      value: record.value,
      domain: typeof record.domain === "string" ? record.domain : undefined,
      path: typeof record.path === "string" ? record.path : undefined,
      expirationDate: typeof record.expirationDate === "number" ? record.expirationDate : undefined
    });
  }
  return cookies;
}

/**
 * @param {CookieRecord[]} cookies
 * @returns {string}
 */
export function cookieHeader(cookies) {
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
}

/**
 * @param {CookieRecord[]} cookies
 * @param {string} name
 * @returns {string | null}
 */
export function cookieValue(cookies, name) {
  return cookies.find((cookie) => cookie.name === name)?.value ?? null;
}

/**
 * Structured, secret-free session diagnostics used by `doctor` and `health`.
 *
 * @param {{file: string, portal: string, required?: string[], maxAgeHours?: number}} args
 * @returns {{ok: boolean, portal: string, file: string, exists: boolean, age_hours: number | null, cookie_count: number, required_present: string[], required_missing: string[], expired: number, warnings: string[], remediation: string}}
 */
export function sessionReport(args) {
  const required = args.required ?? [];
  const maxAgeHours = args.maxAgeHours ?? 24 * 14;
  const report = {
    ok: false,
    portal: args.portal,
    file: args.file,
    exists: false,
    age_hours: null,
    cookie_count: 0,
    required_present: [],
    required_missing: [...required],
    expired: 0,
    warnings: [],
    remediation: sessionRemediation(args.portal, args.file)
  };
  if (!args.file || !fs.existsSync(args.file)) {
    report.warnings.push("Cookie file is missing.");
    return report;
  }
  report.exists = true;
  const stat = fs.statSync(args.file);
  report.age_hours = Math.round(((Date.now() - stat.mtimeMs) / 3_600_000) * 10) / 10;
  if (report.age_hours > maxAgeHours) {
    report.warnings.push(`Cookie file is ${formatHours(report.age_hours)} old.`);
  }
  try {
    const cookies = loadCookieJar(args.file);
    report.cookie_count = cookies.length;
    const names = new Set(cookies.map((cookie) => cookie.name));
    report.required_present = required.filter((name) => names.has(name));
    report.required_missing = required.filter((name) => !names.has(name));
    const nowSeconds = Math.floor(Date.now() / 1000);
    report.expired = cookies.filter(
      (cookie) => typeof cookie.expirationDate === "number" && cookie.expirationDate > 0 && cookie.expirationDate < nowSeconds
    ).length;
    if (report.expired > 0) report.warnings.push(`${report.expired} cookie(s) are past their expiry date.`);
    report.ok = report.required_missing.length === 0 && report.expired === 0;
  } catch (error) {
    report.warnings.push(error instanceof Error ? error.message : String(error));
  }
  return report;
}

/**
 * Throw a typed SESSION_EXPIRED error unless the jar has all required cookies.
 *
 * @param {CookieRecord[]} cookies
 * @param {string[]} required
 * @param {string} portal
 * @param {string} [file]
 */
export function assertRequiredCookies(cookies, required, portal, file) {
  const names = new Set(cookies.map((cookie) => cookie.name));
  const missing = required.filter((name) => !names.has(name));
  if (missing.length > 0) {
    throw new AppError("SESSION_EXPIRED", sessionRemediation(portal, file), {
      missing_cookies: missing
    });
  }
}
