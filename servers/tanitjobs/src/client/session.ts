import fs from "node:fs";
import { COOKIE_FILE } from "../config.js";
import { AppError } from "../util/errors.js";

export interface CookieRecord {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  expirationDate?: number;
}

let cached: { mtimeMs: number; cookies: CookieRecord[] } | null = null;

export function loadCookies(): CookieRecord[] {
  if (!fs.existsSync(COOKIE_FILE)) {
    throw new AppError(
      "INVALID_INPUT",
      `TanitJobs cookie file not found: ${COOKIE_FILE}. Export the PHPSESSID and session_key cookies.`,
    );
  }
  const stat = fs.statSync(COOKIE_FILE);
  if (cached && cached.mtimeMs === stat.mtimeMs) return cached.cookies;

  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(COOKIE_FILE, "utf8"));
  } catch (error) {
    throw new AppError("INVALID_INPUT", `Invalid cookie JSON: ${COOKIE_FILE}`);
  }
  if (!Array.isArray(parsed)) {
    throw new AppError("INVALID_INPUT", "Cookie file must contain a JSON array.");
  }
  const cookies: CookieRecord[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (typeof record.name !== "string" || typeof record.value !== "string") continue;
    cookies.push({
      name: record.name,
      value: record.value,
      domain: typeof record.domain === "string" ? record.domain : undefined,
      path: typeof record.path === "string" ? record.path : undefined,
      expirationDate:
        typeof record.expirationDate === "number" ? record.expirationDate : undefined,
    });
  }
  if (cookies.length === 0) {
    throw new AppError("INVALID_INPUT", "No valid cookies found in the cookie file.");
  }
  cached = { mtimeMs: stat.mtimeMs, cookies };
  return cookies;
}

export function cookieHeader(cookies: CookieRecord[]): string {
  return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
}

export function hasSessionCookie(cookies: CookieRecord[]): boolean {
  return cookies.some((cookie) => cookie.name === "PHPSESSID") &&
    cookies.some((cookie) => cookie.name === "session_key");
}
