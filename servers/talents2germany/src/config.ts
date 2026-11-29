import { cookieFile, envPath, paths } from "job-application-core";

export const SITE = {
  origin: "https://candidate.talents2germany.de",
  name: "Talents2Germany",
  description: "German job placement portal for international engineers (candidate app).",
} as const;

export const SERVER = { name: "talents2germany-mcp", version: "1.0.0" } as const;

export const HTTP = {
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  acceptLanguage: "en-GB,en;q=0.9,en-US;q=0.8,ar;q=0.7,fr;q=0.6",
  timeoutMs: 25_000,
  retries: 2,
  minGapMs: 250,
} as const;

export const PATHS = {
  profile: "/profile",
} as const;

// Filesystem locations from the shared core only.
export const COOKIE_FILE = envPath("T2G_COOKIE_FILE", cookieFile("talents2germany"));
export const TRACKER_FILE = envPath("T2G_TRACKER_FILE", paths.tracker);