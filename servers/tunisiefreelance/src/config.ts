import { BROWSER_URL, envPath, paths, receiptDir } from "job-application-core";

export const SITE = {
  origin: "https://tunisiefreelance.tn",
  name: "Tunisie Freelance",
  description: "Tunisian freelance marketplace: clients post jobs, freelancers send proposals (paid with units).",
} as const;

export const SERVER = { name: "tunisiefreelance-mcp", version: "1.1.0" } as const;
export const PORTAL = "tunisiefreelance";

export const LIMITS = {
  defaultPageSize: 20,
  maxPageSize: 100,
  maxDescriptionChars: 30_000,
  minCoverLetterChars: 80,
  maxCoverLetterChars: 4_000,
} as const;

export const API = {
  csrf: "/api/csrf-token",
  refresh: "/api/user/refresh-token",
  me: "/api/user/me",
  jobs: "/api/jobs",
  jobBySlug: (slug: string) => `/api/jobs/by-slug/${encodeURIComponent(slug)}`,
  saveJob: (id: string) => `/api/jobs/${encodeURIComponent(id)}/save`,
  savedJobs: "/api/jobs/saved",
  myApplications: "/api/applications/my",
  applications: "/api/applications",
} as const;

/** Category slugs seen on the board (the `category` filter is exact). */
export const CATEGORIES = [
  "web-development",
  "design",
  "marketing",
  "video",
  "writing",
  "education-tutoring",
  "mobile-development",
  "data-ai",
] as const;

export const CURRENCIES = ["TND", "EUR", "USD"] as const;

// Filesystem locations come from the shared core (packages/core/lib/paths.js).
// Never hardcode a path here; the TUNISIEFREELANCE_* variables exist only for tests and overrides.
export const BROWSER = {
  url: envPath("TUNISIEFREELANCE_BROWSER_URL", BROWSER_URL),
  tokenFile: envPath("TUNISIEFREELANCE_BROWSER_TOKEN_FILE", paths.browserToken),
} as const;
export const RECEIPT_DIR = envPath("TUNISIEFREELANCE_RECEIPT_DIR", receiptDir(PORTAL));
export const TRACKER_FILE = envPath("TUNISIEFREELANCE_TRACKER_FILE", paths.tracker);
