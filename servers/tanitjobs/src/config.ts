import { cookieFile, envPath, paths, receiptDir } from "job-application-core";

export const SITE = {
  origin: "https://www.tanitjobs.com",
  name: "TanitJobs",
  description: "Tunisian job board with direct applications and candidate accounts.",
} as const;

export const SERVER = {
  name: "tanitjobs-mcp",
  version: "1.0.0",
} as const;

export const HTTP = {
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  acceptLanguage: "fr-FR,fr;q=0.9,en;q=0.7,ar;q=0.5",
  timeoutMs: 25_000,
  retries: 2,
  minGapMs: 250,
} as const;

export const LIMITS = {
  defaultPageSize: 20,
  maxPageSize: 50,
  maxPage: 50,
  maxDescriptionChars: 30_000,
  maxCommentsChars: 8_000,
  maxApplications: 100,
} as const;

export const TTL = {
  search: 60_000,
  job: 120_000,
  applications: 30_000,
  profile: 120_000,
  applyForm: 30_000,
} as const;

export const PATHS = {
  search: "/jobs/",
  job: "/job",
  apply: "/apply-now/",
  applications: "/system/applications/view/",
  savedJobs: "/system/classifieds/saved_listings/",
  profile: "/edit-profile/",
  resume: "/my-listings/resume/",
  contact: "/contact/",
} as const;

// Filesystem locations come from the shared core (packages/core/lib/paths.js).
// Never hardcode a path here; the TANITJOBS_* variables exist only for tests and overrides.
export const COOKIE_FILE = envPath("TANITJOBS_COOKIE_FILE", cookieFile("tanitjobs"));
export const RECEIPT_DIR = envPath("TANITJOBS_RECEIPT_DIR", receiptDir("tanitjobs"));
export const TRACKER_FILE = envPath("TANITJOBS_TRACKER_FILE", paths.tracker);
export const PROFILE_FILE = envPath("TANITJOBS_PROFILE_FILE", paths.profile);
export const CV_FILE = envPath("TANITJOBS_CV_FILE", paths.cvEnglish);
export const CV_FILE_FR = envPath("TANITJOBS_CV_FILE_FR", paths.cvFrench);
