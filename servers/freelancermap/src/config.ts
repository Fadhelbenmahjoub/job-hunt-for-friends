import { cookieFile, envPath, paths, receiptDir } from "job-application-core";

export const SITE = {
  origin: "https://www.freelancermap.com",
  name: "freelancermap",
  description: "International freelance and contract project marketplace (0% commission).",
} as const;

export const SERVER = { name: "freelancermap-mcp", version: "1.0.0" } as const;
export const PORTAL = "freelancermap";

export const HTTP = {
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  acceptLanguage: "en-US,en;q=0.9,fr;q=0.7",
  timeoutMs: 30_000,
  retries: 2,
  minGapMs: 400,
} as const;

export const LIMITS = {
  /** The site returns 22 projects per page; this cannot be changed. */
  pageSize: 22,
  maxPage: 50,
  maxDescriptionChars: 30_000,
  maxCoverLetterChars: 8_000,
  minCoverLetterChars: 80,
  maxConversations: 50,
} as const;

export const TTL = { search: 60_000, project: 120_000, account: 30_000 } as const;

export const PATHS = {
  home: "/",
  search: "/projects",
  project: (slug: string) => `/project/${slug}`,
  dashboard: "/my_account.html",
  watchlist: "/watchlist_projects.html",
  pobox: "/app/pobox/main",
  settings: "/dashboard/settings",
  login: "/login",
  apiApply: "/api/projects/apply",
  apiWatchlist: "/api/memolist_projects.json",
  apiWatchlistItem: (id: number | string) => `/api/memolist_projects/${id}`,
  apiConversations: "/api/conversations",
  apiReply: (id: number | string) => `/api/conversations/${id}/reply`,
  apiUnread: "/api/conversations/unread-counts",
} as const;

/** Values the site uses for the remoteInPercent filter. */
export const REMOTE = { remote: "100", hybrid: "50", on_site: "0" } as const;
export const CONTRACT_TYPES = ["contracting", "permanent_position", "employee_leasing"] as const;
/** Sort order ids used by the search form. */
export const SORT = { newest: "1", relevance: "2" } as const;

// Filesystem locations come from the shared core (packages/core/lib/paths.js).
// Never hardcode a path here; the FREELANCERMAP_* variables exist only for tests and overrides.
export const COOKIE_FILE = envPath("FREELANCERMAP_COOKIE_FILE", cookieFile(PORTAL));
export const RECEIPT_DIR = envPath("FREELANCERMAP_RECEIPT_DIR", receiptDir(PORTAL));
export const TRACKER_FILE = envPath("FREELANCERMAP_TRACKER_FILE", paths.tracker);
export const CV_FILE = envPath("FREELANCERMAP_CV_FILE", paths.cvEnglish);
