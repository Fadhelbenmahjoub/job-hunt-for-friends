import { BROWSER_URL, envPath, paths, receiptDir } from "job-application-core";

export const SITE = {
  origin: "https://app.thecareeros.com",
  name: "CareerOS",
  description: "University career platform: aggregated job board plus a personal application tracker.",
} as const;

export const SERVER = { name: "careeros-mcp", version: "1.0.0" } as const;
export const PORTAL = "careeros";

export const LIMITS = {
  /** The API returns 20 jobs per page; this cannot be changed. */
  pageSize: 20,
  maxPage: 100,
  maxDescriptionChars: 30_000,
} as const;

/** Exact values the search API accepts (case-sensitive). */
export const WORK_MODES = ["Remote", "Hybrid", "On-Site"] as const;
export const JOB_TYPES = ["Full-time", "Part-time", "Internship", "Contract"] as const;

export const API = {
  self: "/api/v1/users/self",
  profile: "/api/v1/users/self/profile",
  search: "/api/v1/jobs/search",
  job: (id: string) => `/api/v1/jobs/${id}`,
  saveJob: (id: string) => `/api/v2/jobs/${id}`,
  unsaveJob: (id: string) => `/api/v1/jobs/${id}`,
  markApplied: (id: string) => `/api/v1/jobs/${id}/apply`,
  tracker: "/api/v2/applications",
} as const;

// Filesystem locations come from the shared core (packages/core/lib/paths.js).
// Never hardcode a path here; the CAREEROS_* variables exist only for tests and overrides.
export const BROWSER = {
  url: envPath("CAREEROS_BROWSER_URL", BROWSER_URL),
  tokenFile: envPath("CAREEROS_BROWSER_TOKEN_FILE", paths.browserToken),
} as const;
export const RECEIPT_DIR = envPath("CAREEROS_RECEIPT_DIR", receiptDir(PORTAL));
export const TRACKER_FILE = envPath("CAREEROS_TRACKER_FILE", paths.tracker);
