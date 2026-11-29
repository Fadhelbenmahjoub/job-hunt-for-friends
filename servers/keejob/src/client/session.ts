import fs from "node:fs";
import { COOKIE_FILE } from "../config.js";
import { AppError } from "../util/errors.js";

export interface CookieRecord {
  name: string;
  value: string;
  domain?: string;
  path?: string;
}

let cached: { mtimeMs: number; cookies: CookieRecord[] } | null = null;

export function loadCookies(): CookieRecord[] {
  if (!fs.existsSync(COOKIE_FILE)) {
    throw new AppError("INVALID_INPUT", `Keejob cookie file not found: ${COOKIE_FILE}`);
  }
  const stat = fs.statSync(COOKIE_FILE);
  if (cached && cached.mtimeMs === stat.mtimeMs) return cached.cookies;
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(COOKIE_FILE, "utf8"));
  } catch {
    throw new AppError("INVALID_INPUT", `Invalid cookie JSON: ${COOKIE_FILE}`);
  }
  if (!Array.isArray(parsed)) throw new AppError("INVALID_INPUT", "Cookie file must be a JSON array.");
  const cookies: CookieRecord[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    if (typeof record.name !== "string" || typeof record.value !== "string") continue;
    cookies.push({ name: record.name, value: record.value });
  }
  if (!cookies.length) throw new AppError("INVALID_INPUT", "No cookies found.");
  cached = { mtimeMs: stat.mtimeMs, cookies };
  return cookies;
}

export function cookieHeader(cookies: CookieRecord[]): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join("; ");
}

export function csrfToken(cookies: CookieRecord[]): string | null {
  return cookies.find((c) => c.name === "csrftoken")?.value ?? null;
}
